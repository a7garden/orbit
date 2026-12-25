import AVFoundation
import UIKit
import VisionKit

@MainActor
final class Scanner: UIViewController, DataScannerViewControllerDelegate {
  let scanner = DataScannerViewController(
    recognizedDataTypes: [.barcode(symbologies: [.qr])], qualityLevel: .balanced,
    recognizesMultipleItems: false)
  var result: CheckedContinuation<Object, Error>?
  static func scan(from owner: UIViewController) async throws -> Object {
    guard DataScannerViewController.isSupported, await AVCaptureDevice.requestAccess(for: .video),
      DataScannerViewController.isAvailable, owner.presentedViewController == nil
    else { throw HostError.camera }
    let view = Scanner()
    view.modalPresentationStyle = .fullScreen
    return try await withCheckedThrowingContinuation { continuation in
      view.result = continuation
      owner.present(view, animated: true)
    }
  }
  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .black
    scanner.delegate = self
    addChild(scanner)
    scanner.view.frame = view.bounds
    scanner.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    view.addSubview(scanner.view)
    scanner.didMove(toParent: self)
    let cancel = UIButton(type: .close)
    cancel.addTarget(self, action: #selector(close), for: .touchUpInside)
    cancel.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(cancel)
    NSLayoutConstraint.activate([
      cancel.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor, constant: 12),
      cancel.trailingAnchor.constraint(
        equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -16),
      cancel.widthAnchor.constraint(equalToConstant: 44),
      cancel.heightAnchor.constraint(equalToConstant: 44),
    ])
  }
  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    do { try scanner.startScanning() } catch { finish(.failure(HostError.camera)) }
  }
  @objc func close() { finish(.failure(HostError.cancelled)) }
  func finish(_ value: Result<Object, Error>) {
    guard let result else { return }
    self.result = nil
    scanner.stopScanning()
    dismiss(animated: true) { result.resume(with: value) }
  }
  func dataScanner(
    _ scanner: DataScannerViewController,
    becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable
  ) { finish(.failure(HostError.camera)) }
  func dataScanner(
    _ scanner: DataScannerViewController, didAdd addedItems: [RecognizedItem],
    allItems: [RecognizedItem]
  ) {
    for item in addedItems {
      guard case .barcode(let barcode) = item, let raw = barcode.payloadStringValue,
        raw.utf8.count < 512,
        let data = (try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? Object,
        data["orbit"] as? Int == 1,
        let address = data["address"] as? String, let endpoint = try? Connection.endpoint(address),
        let code = data["code"] as? String,
        code.range(of: "^[0-9]{8}$", options: .regularExpression) != nil
      else { continue }
      finish(.success(["address": endpoint, "code": code]))
      break
    }
  }
}
