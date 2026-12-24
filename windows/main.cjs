const {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  Notification,
  powerSaveBlocker,
  Tray,
  shell,
} = require('electron')
const { fork } = require('node:child_process')
const { join, basename } = require('node:path')
const { latestTag, releases, newer } = require('./release.cjs')
const url = 'http://127.0.0.1:47821/'
const root = join(process.resourcesPath, 'runtime')
let tray, win, host, blocker, notified, checking
let closing = false,
  ready = false,
  failures = 0
let visible = !process.argv.includes('--background')
let releaseURL = releases
const { readFileSync } = require('node:fs')
const languages = ['ko', 'en', 'ja', 'zh-CN', 'zh-TW']
let strings = {}
function setLanguage(code) {
  if (!languages.includes(code)) return
  strings = code === 'ko' ? {} : JSON.parse(readFileSync(join(root, 'locales', code + '.json'), 'utf8'))
  menu()
}
function orbitText(key) {
  return strings[key.trim()] ? key.replace(key.trim(), () => strings[key.trim()]) : key
}
function menu() {
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: orbitText('Orbit 열기'), click: show },
      {
        label: orbitText('로그인 시 백그라운드 실행'),
        type: 'checkbox',
        checked: app.getLoginItemSettings({ args: ['--background'] }).openAtLogin,
        click: ({ checked }) => app.setLoginItemSettings({ openAtLogin: checked, args: ['--background'] }),
      },
      {
        label: orbitText('업데이트 확인 · ') + app.getVersion(),
        click: async () => {
          const message = await check()
          const { response } = await dialog.showMessageBox({
            message,
            buttons: [orbitText('닫기'), orbitText('GitHub 릴리스 열기')],
          })
          if (response === 1) await shell.openExternal(releaseURL)
        },
      },
      { label: orbitText('Orbit 종료'), click: () => app.quit() },
    ]),
  )
}
async function latest() {
  try {
    const tag = await latestTag()
    if (!newer(app.getVersion(), tag)) return orbitText('최신 버전입니다.')
    releaseURL = releases + '/tag/' + tag
    if (tag !== notified) {
      notified = tag
      const notice = new Notification({
        title: orbitText('Orbit 업데이트'),
        body: tag + orbitText(' 설치본을 확인하세요.'),
      })
      notice.on('click', () => shell.openExternal(releaseURL))
      notice.show()
    }
    return tag + orbitText(' 사용 가능 · 트레이 → 업데이트 확인에서 릴리스를 여세요.')
  } catch {
    return orbitText('업데이트 확인 실패 · 네트워크를 확인하거나 GitHub 릴리스 페이지를 여세요.')
  }
}
function check() {
  checking ??= latest().finally(() => {
    checking = undefined
  })
  return checking
}
function show() {
  visible = true
  if (!ready) return
  if (!win) {
    win = new BrowserWindow({
      width: 1280,
      height: 850,
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        preload: join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        additionalArguments: ['--orbit-version=' + app.getVersion()],
      },
    })
    win.webContents.on('will-navigate', (e, dest) => {
      if (!dest.startsWith(url)) e.preventDefault()
    })
    win.webContents.setWindowOpenHandler(({ url: dest }) => {
      if (/^https?:\/\//i.test(dest)) void shell.openExternal(dest)
      return { action: 'deny' }
    })
    win.on('close', (e) => {
      if (!closing) {
        e.preventDefault()
        visible = false
        win.hide()
      }
    })
    win.on('closed', () => {
      win = undefined
    })
    void win.loadURL(url)
  }
  win.show()
  win.focus()
}
function handle(name, fn) {
  ipcMain.handle(name, (e, value) => {
    if (
      !ready ||
      !win ||
      e.sender !== win.webContents ||
      e.senderFrame !== win.webContents.mainFrame ||
      !e.senderFrame.url.startsWith(url)
    )
      throw Error('Unexpected client')
    return fn(value)
  })
}
function power(on) {
  if (on && blocker === undefined) blocker = powerSaveBlocker.start('prevent-app-suspension')
  if (!on && blocker !== undefined) {
    powerSaveBlocker.stop(blocker)
    blocker = undefined
  }
}
function start() {
  if (closing) return
  const child = (host = fork(join(root, 'server/main.ts'), ['--pi'], {
    cwd: root,
    execPath: join(root, 'node.exe'),
    execArgv: [],
    windowsHide: true,
    silent: true,
    env: { ...process.env, ORBIT_PORT: '47821', PATH: root + ';' + process.env.PATH },
  }))
  child.stdout.resume()
  child.stderr.resume()
  const timeout = setTimeout(() => child.kill(), 60000)
  child.on('error', () => {})
  child.on('message', (data) => {
    if (closing || child !== host) return
    if (data?.ready === 47821) {
      clearTimeout(timeout)
      ready = true
      if (visible) show()
    }
    if (typeof data?.awake === 'boolean') power(data.awake)
  })
  const stable = setTimeout(() => {
    failures = 0
  }, 120000)
  child.once('close', () => {
    clearTimeout(timeout)
    clearTimeout(stable)
    host = undefined
    ready = false
    power(false)
    if (closing) return app.quit()
    if (win) win.destroy()
    if (++failures <= 3) setTimeout(start, 2000 * failures)
    else {
      dialog.showErrorBox(
        'Orbit',
        orbitText('호스트를 시작할 수 없습니다. 기존 Orbit 호스트와 포트 47821을 확인하세요.'),
      )
      app.quit()
    }
  })
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.setAppUserModelId('com.a7garden.orbit')
  app.on('second-instance', show)
  app.on('window-all-closed', () => {})
  app.on('before-quit', (e) => {
    if (!host) return
    e.preventDefault()
    if (closing) return
    closing = true
    if (host.connected) host.send('shutdown')
    setTimeout(() => host?.kill(), 15000).unref()
  })
  app.whenReady().then(async () => {
    tray = new Tray(await app.getFileIcon(process.execPath))
    tray.setToolTip('Orbit')
    tray.on('double-click', show)
    const tag = new Intl.Locale(app.getLocale())
    setLanguage(
      tag.language === 'zh'
        ? tag.maximize().script === 'Hant'
          ? 'zh-TW'
          : 'zh-CN'
        : languages.includes(tag.language)
          ? tag.language
          : 'en',
    )
    handle('language', setLanguage)
    handle(
      'folder',
      async () => (await dialog.showOpenDialog(win, { properties: ['openDirectory'] })).filePaths[0],
    )
    handle('target', async () => {
      const file = (
        await dialog.showOpenDialog(win, {
          properties: ['openFile'],
          filters: [{ name: orbitText('Windows 앱'), extensions: ['exe'] }],
        })
      ).filePaths[0]
      return file && basename(file)
    })
    handle('update', check)
    start()
    void check()
    setInterval(check, 6 * 60 * 60 * 1000).unref()
  })
}
