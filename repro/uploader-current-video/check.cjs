'use strict'
// Run with Node 20+ and a local checkout of AntmJS/vantui.
// No npm workspace installation, app build, or network access is needed by this test.
const assert = require('node:assert/strict')
const { test, after, beforeEach, afterEach } = require('node:test')
const {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
} = require('node:fs')
const path = require('node:path')
const React = require('react')
const { act, create } = require('react-test-renderer')
const ts = require('typescript')

const repo = path.resolve(process.argv[2] || '.')
const src = path.join(repo, 'packages/vantui/src')
const work = mkdtempSync(path.join(__dirname, '.preview-'))
after(() => rmSync(work, { recursive: true, force: true }))
function emit(name, code) {
  const dest = path.join(work, name + '.js')
  mkdirSync(path.dirname(dest), { recursive: true })
  writeFileSync(dest, code)
}
for (const file of [
  'uploader/index.tsx',
  'uploader/utils.ts',
  'uploader/wxs.ts',
  'default-props/index.ts',
  'common/validator.ts',
  'utils/type.ts',
  'wxs/add-unit.ts',
  'wxs/style.ts',
  'wxs/array.ts',
  'wxs/object.ts',
]) {
  const output = ts.transpileModule(
    readFileSync(path.join(src, file), 'utf8'),
    {
      fileName: file,
      reportDiagnostics: true,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2019,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
    },
  )
  assert.deepEqual(output.diagnostics, [], file)
  emit(file.replace(/\.tsx?$/, ''), output.outputText)
}
emit(
  'node_modules/@tarojs/components/index',
  "module.exports = {View:'view', Text:'text', Image:'image', Video:'video'}",
)
emit(
  'node_modules/@tarojs/taro/index',
  "module.exports = {pxTransform: x=>x+'px', showToast: x=>wx.showToast(x), previewImage:x=>wx.previewImage(x)}",
)
emit('icon/index', "module.exports = 'icon'")
emit('loading/index', "module.exports = 'loading'")
emit(
  'common/utils',
  "exports.pickExclude = () => {throw new Error('out of scope')}",
)
const { Uploader } = require(path.join(work, 'uploader/index.js'))
const A = { url: 'a.mp4' }
const B = { url: 'b.mp4' }
const C = { url: 'c.MOV' }
const IMG = { url: 'i.jpg' }
const DOC = { url: 'note.pdf' }
const originalEnv = process.env.TARO_ENV
const calls = [],
  images = [],
  toasts = []
let tree
beforeEach(() => {
  process.env.TARO_ENV = 'weapp'
  calls.length = images.length = toasts.length = 0
  global.wx = {
    previewMedia: (arg) => calls.push(arg),
    previewImage: (arg) => images.push(arg),
    showToast: (arg) => toasts.push(arg),
  }
})
afterEach(() => {
  if (tree) act(() => tree.unmount())
  tree = undefined
  delete global.wx
  if (originalEnv === undefined) delete process.env.TARO_ENV
  else process.env.TARO_ENV = originalEnv
})
function render(fileList, more = {}) {
  const element = React.createElement(Uploader, { fileList, ...more })
  act(() => {
    if (tree) tree.update(element)
    else tree = create(element)
  })
}
function tap(position, asString = false) {
  const target = tree.root.findAllByType('video')[position]
  assert.ok(target, 'Missing video at position ' + position)
  const raw = target.props['data-index']
  assert.ok(Number.isInteger(raw))
  const index = asString ? String(raw) : raw
  act(() => target.props.onClick({ currentTarget: { dataset: { index } } }))
}
function expectCall(index, urls, nth = 0) {
  const call = calls[nth]
  assert.ok(call)
  assert.deepEqual(
    call.sources.map((x) => x.url),
    urls,
  )
  assert.ok(call.sources.every((x) => x.type === 'video'))
  // The platform defaults current to 0 when the caller omits it.
  assert.equal(call.current ?? 0, index)
  assert.equal(call.sources[call.current ?? 0].url, urls[index])
}

const custom = { type: 'video', url: 'media/42' }
const sample = [
  ['only video', [A], 0, ['a.mp4']],
  ['second video', [A, B], 1, ['a.mp4', 'b.mp4']],
  ['third video', [A, B, C], 2, ['a.mp4', 'b.mp4', 'c.MOV']],
  ['first video after photo', [IMG, A, B], 0, ['a.mp4', 'b.mp4']],
  ['second video after photo', [IMG, A, B], 1, ['a.mp4', 'b.mp4']],
  ['PDF between videos', [A, DOC, B, IMG], 1, ['a.mp4', 'b.mp4']],
  [
    'mixed list and string dataset',
    [IMG, A, DOC, B, C],
    2,
    ['a.mp4', 'b.mp4', 'c.MOV'],
    true,
  ],
  ['duplicate URLs', [A, IMG, { ...A }], 1, ['a.mp4', 'a.mp4']],
  ['same object repeated', [A, A], 1, ['a.mp4', 'a.mp4']],
  ['declared type', [IMG, B, custom], 1, ['b.mp4', 'media/42']],
  [
    'isVideo flag',
    [B, { isVideo: true, url: 'asset/9' }],
    1,
    ['b.mp4', 'asset/9'],
  ],
  [
    'explicit opt-out',
    [A, { isVideo: false, url: 'hidden.mp4' }, B],
    1,
    ['a.mp4', 'b.mp4'],
  ],
]
for (const [name, list, index, urls, asString] of sample) {
  test(name, () => {
    const before = JSON.stringify(list)
    render(list)
    tap(index, asString)
    assert.equal(calls.length, 1)
    expectCall(index, urls)
    assert.equal(JSON.stringify(list), before)
  })
}
test('prop update removes a preceding video and changes order', () => {
  render([A, B, C])
  tap(2)
  render([DOC, C, IMG, B])
  tap(1)
  tap(0)
  assert.equal(calls.length, 3)
  expectCall(1, ['c.MOV', 'b.mp4'], 1)
  expectCall(0, ['c.MOV', 'b.mp4'], 2)
})
test('disabled preview and later re-enabling', () => {
  render([A, B], { previewFullImage: false })
  tap(1)
  assert.equal(calls.length, 0)
  render([A, B], { previewFullImage: true })
  tap(1)
  assert.equal(calls.length, 1)
  expectCall(1, ['a.mp4', 'b.mp4'])
})
test('H5 does not invoke wx', () => {
  process.env.TARO_ENV = 'h5'
  render([A, B])
  tap(1)
  assert.equal(calls.length, 0)
})
test('image preview still uses URLs', () => {
  render([A, IMG, B, { url: 'k.png' }])
  const img = tree.root.findAllByType('image')[1]
  act(() =>
    img.props.onClick({
      currentTarget: { dataset: { index: img.props['data-index'] } },
    }),
  )
  assert.equal(calls.length, 0)
  assert.deepEqual(images[0].urls, ['i.jpg', 'k.png'])
  assert.equal(images[0].current, 'k.png')
})
test('preview callback keeps the full list index', () => {
  const details = []
  render([IMG, A, DOC, B], {
    name: 'files',
    onClickPreview: (e) => details.push(e.detail),
  })
  const video = tree.root.findAllByType('video')[1]
  const wrapper = video.parent
  act(() =>
    wrapper.props.onClick({
      currentTarget: { dataset: { index: wrapper.props['data-index'] } },
    }),
  )
  assert.equal(details[0].index, 3)
  assert.equal(details[0].name, 'files')
  assert.equal(details[0].url, 'b.mp4')
})
test('preview failure retains its toast', () => {
  render([A])
  tap(0)
  calls[0].fail()
  assert.deepEqual(toasts, [{ title: '预览视频失败', icon: 'none' }])
})

test('detached index does not start a different preview', () => {
  render([IMG, A, B])
  const video = tree.root.findAllByType('video')[1]
  for (const index of [0, 7, undefined, -1]) {
    act(() => video.props.onClick({ currentTarget: { dataset: { index } } }))
  }
  assert.equal(calls.length, 0)
})

test('all layouts with 1-4 items (video, image or PDF)', () => {
  let taps = 0
  const failures = []
  for (let size = 1; size <= 4; size++) {
    for (let n = 0; n < 3 ** size; n++) {
      const layout = n.toString(3).padStart(size, '0')
      const list = Array.from(layout, (ch, k) => ({
        url: k + ['.mp4', '.jpg', '.pdf'][Number(ch)],
      }))
      const urls = list.filter((f) => f.url.endsWith('.mp4')).map((f) => f.url)
      render(list)
      assert.equal(tree.root.findAllByType('video').length, urls.length)
      for (let index = 0; index < urls.length; index++) {
        const nth = calls.length
        tap(index, taps % 2 === 0)
        taps++
        assert.equal(calls.length, nth + 1)
        const call = calls[nth]
        assert.deepEqual(
          call.sources.map((s) => s.url),
          urls,
        )
        if ((call.current ?? 0) !== index)
          failures.push({ layout, index, actual: call.current ?? 0 })
      }
    }
  }
  assert.equal(taps, 142)
  assert.equal(
    failures.length,
    0,
    failures.length + ' wrong positions across ' + taps + ' clicks',
  )
})
