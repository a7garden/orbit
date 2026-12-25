// Flatten the existing Orbit mark onto its own background for the iOS icon.
import CoreGraphics
import Foundation
import ImageIO

let directory = URL(
  fileURLWithPath: ".build/mobile/Assets.xcassets/AppIcon.appiconset", isDirectory: true)
try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
let file = URL(fileURLWithPath: "public/axis.png")
let mark = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(file as CFURL, nil)!, 0, nil)!
let context = CGContext(
  data: nil, width: 1024, height: 1024, bitsPerComponent: 8, bytesPerRow: 0,
  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let rect = CGRect(x: 0, y: 0, width: 1024, height: 1024)
context.setFillColor(red: 0.09, green: 0.094, blue: 0.1, alpha: 1)
context.fill(rect)
context.draw(mark, in: rect)
let output = CGImageDestinationCreateWithURL(
  directory.appendingPathComponent("Orbit.png") as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(output, context.makeImage()!, nil)
precondition(CGImageDestinationFinalize(output))
try
  #"{"images":[{"filename":"Orbit.png","idiom":"universal","platform":"ios","size":"1024x1024"}],"info":{"author":"xcode","version":1}}"#
  .write(to: directory.appendingPathComponent("Contents.json"), atomically: true, encoding: .utf8)
try #"{"info":{"author":"xcode","version":1}}"#.write(
  to: directory.deletingLastPathComponent().appendingPathComponent("Contents.json"),
  atomically: true, encoding: .utf8)
