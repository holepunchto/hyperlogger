const test = require('brittle')
const fs = require('fs')
const path = require('path')
const { createLogger, captureConsole, entries } = require('./helper')

test('child-logger - every level carries the child attributes', async (t) => {
  const { file, logger } = await createLogger(t, { level: 'DEBUG' })
  const child = logger.child({ plugin: 'rooms' })

  child.debug('d', { n: 1 })
  child.info('i', { n: 2 })
  child.warn('w', { n: 3 })
  child.error('e', { n: 4 })

  t.alike(entries(file), [
    { severityText: 'DEBUG', body: 'd', attributes: { plugin: 'rooms', n: 1 } },
    { severityText: 'INFO', body: 'i', attributes: { plugin: 'rooms', n: 2 } },
    { severityText: 'WARN', body: 'w', attributes: { plugin: 'rooms', n: 3 } },
    { severityText: 'ERROR', body: 'e', attributes: { plugin: 'rooms', n: 4 } }
  ])
})

test('child-logger - verbose levels carry the child attributes when verbose is on', async (t) => {
  const { file, logger } = await createLogger(t, { level: 'DEBUG', verbose: true })
  const child = logger.child({ plugin: 'rooms' })

  child.verboseDebug('vd')
  child.verboseInfo('vi', { n: 1 })

  t.alike(entries(file), [
    { severityText: 'DEBUG', body: 'vd', attributes: { plugin: 'rooms' } },
    { severityText: 'INFO', body: 'vi', attributes: { plugin: 'rooms', n: 1 } }
  ])
})

test('child-logger - verbose levels write nothing when verbose is off', async (t) => {
  const { file, logger } = await createLogger(t, { level: 'DEBUG' })
  const child = logger.child({ plugin: 'rooms' })

  child.verboseDebug('vd')
  child.verboseInfo('vi')
  child.info('kept')

  t.alike(
    entries(file).map((entry) => entry.body),
    ['kept']
  )
})

test('child-logger - the root level filters child records', async (t) => {
  const { file, logger } = await createLogger(t, { level: 'WARN' })
  const child = logger.child({ plugin: 'rooms' })

  child.debug('dropped')
  child.info('dropped')
  child.warn('kept')
  child.error('kept too')

  t.alike(
    entries(file).map((entry) => entry.body),
    ['kept', 'kept too']
  )
})

test('child-logger - the call attributes win over the child attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ roomId: 'abc', plugin: 'rooms' })

  child.info('m', { roomId: 'xyz' })

  t.alike(entries(file)[0].attributes, { roomId: 'xyz', plugin: 'rooms' })
})

test('child-logger - a nested child carries every ancestor attribute', async (t) => {
  const { file, logger } = await createLogger(t)
  const call = logger.child({ plugin: 'rooms' }).child({ roomId: 'abc' }).child({ callId: 7 })

  call.info('m')

  t.alike(entries(file)[0].attributes, { plugin: 'rooms', roomId: 'abc', callId: 7 })
})

test('child-logger - a nested child overrides its parent attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const parent = logger.child({ plugin: 'rooms', roomId: 'abc' })
  const child = parent.child({ roomId: 'xyz' })

  child.info('child')
  parent.info('parent')

  t.alike(
    entries(file).map((entry) => entry.attributes),
    [
      { plugin: 'rooms', roomId: 'xyz' },
      { plugin: 'rooms', roomId: 'abc' }
    ]
  )
})

test('child-logger - siblings and parents do not share attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const rooms = logger.child({ plugin: 'rooms' })
  const a = rooms.child({ roomId: 'a' })
  const b = rooms.child({ roomId: 'b' })

  a.info('a')
  b.info('b')
  rooms.info('rooms')
  logger.info('root')

  t.alike(
    entries(file).map((entry) => entry.attributes),
    [{ plugin: 'rooms', roomId: 'a' }, { plugin: 'rooms', roomId: 'b' }, { plugin: 'rooms' }, {}]
  )
})

test('child-logger - a non-plain last argument stays in the body', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })
  const err = new Error('boom')
  const lasts = [err, 'text', 42, null, undefined, [1, 2], new Map([['k', 'v']]), new Date(0)]

  for (const last of lasts) {
    logger.info('m', last)
    child.info('m', last)
  }

  const written = entries(file)
  for (let i = 0; i < written.length; i += 2) {
    const root = written[i]
    const fromChild = written[i + 1]
    t.is(fromChild.body, root.body, `same body as the root for ${root.body}`)
    t.alike(fromChild.attributes, { plugin: 'rooms' })
  }
})

test('child-logger - no arguments still carries the child attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })

  child.info()

  t.alike(entries(file), [{ severityText: 'INFO', body: '', attributes: { plugin: 'rooms' } }])
})

test('child-logger - an empty child writes the same record as the root', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({})

  logger.info('m', 'n', { a: 1 })
  child.info('m', 'n', { a: 1 })
  logger.info('only body')
  child.info('only body')

  const [rootFull, childFull, rootBody, childBody] = entries(file)
  t.alike(childFull, rootFull)
  t.alike(childBody, rootBody)
})

test('child-logger - child attributes are normalised like call attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const circular = { name: 'c' }
  circular.self = circular
  const child = logger.child({ count: 42n, date: new Date(0), circular, missing: undefined })

  child.info('m')

  t.alike(entries(file)[0].attributes, {
    count: '42',
    date: '1970-01-01T00:00:00.000Z',
    circular: { name: 'c', self: '[Circular]' },
    missing: '[Undefined]'
  })
})

test('child-logger - a throwing getter in the call attributes is logged like the root logs it', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms', boom: 'child' })
  const attributes = () => ({
    ok: 1,
    get boom() {
      throw new Error('getter')
    }
  })

  logger.info('m', attributes())
  t.execution(() => child.info('m', attributes()))

  const [root, fromChild] = entries(file)
  t.alike(root.attributes, { ok: 1, boom: '[Unserializable]' })
  t.alike(fromChild.attributes, { plugin: 'rooms', ok: 1, boom: '[Unserializable]' })
})

test('child-logger - a throwing getter in the child attributes is logged, not thrown', async (t) => {
  const { file, logger } = await createLogger(t)
  const attributes = {
    ok: 1,
    get boom() {
      throw new Error('getter')
    }
  }

  let child
  t.execution(() => {
    child = logger.child(attributes)
  })
  child.info('m')

  t.alike(entries(file)[0].attributes, { ok: 1, boom: '[Unserializable]' })
})

test('child-logger - a child reads its attribute getters once, when it is made', async (t) => {
  const { file, logger } = await createLogger(t)
  let reads = 0
  const child = logger.child({
    get count() {
      return ++reads
    }
  })

  child.info('a')
  child.info('b')

  t.is(reads, 1)
  t.alike(
    entries(file).map((entry) => entry.attributes),
    [{ count: 1 }, { count: 1 }]
  )
})

test('child-logger - a __proto__ key stays a data attribute', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child(JSON.parse('{ "__proto__": "child" }'))

  child.info('from the child')
  logger.child({}).info('from the call', JSON.parse('{ "__proto__": "call" }'))

  const [fromChild, fromCall] = entries(file).map((entry) => entry.attributes)
  t.ok(Object.hasOwn(fromChild, '__proto__'))
  t.is(fromChild.__proto__, 'child')
  t.ok(Object.hasOwn(fromCall, '__proto__'))
  t.is(fromCall.__proto__, 'call')
})

test('child-logger - a null-prototype object is accepted as attributes', async (t) => {
  const { file, logger } = await createLogger(t)
  const attributes = Object.create(null)
  attributes.plugin = 'rooms'

  logger.child(attributes).info('m')

  t.alike(entries(file)[0].attributes, { plugin: 'rooms' })
})

test('child-logger - attributes that are not a plain object throw', async (t) => {
  const { logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })
  const invalid = [
    undefined,
    null,
    'room',
    42,
    true,
    Symbol('room'),
    () => {},
    [1, 2],
    new Map(),
    new Date(0),
    new Error('boom'),
    new (class Room {})(),
    Object('boxed')
  ]

  for (const attributes of invalid) {
    t.exception.all(() => logger.child(attributes), TypeError, 'from the root')
    t.exception.all(() => child.child(attributes), TypeError, 'from a child')
  }
})

test('child-logger - changing the attributes object after creation changes nothing', async (t) => {
  const { file, logger } = await createLogger(t)
  const attributes = { roomId: 'abc' }
  const child = logger.child(attributes)

  attributes.roomId = 'changed'
  attributes.added = true
  child.info('m')

  t.alike(entries(file)[0].attributes, { roomId: 'abc' })
})

test('child-logger - the call attributes object is not mutated', async (t) => {
  const { logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })
  const attributes = Object.freeze({ n: 1 })

  child.info('m', attributes)

  t.alike(attributes, { n: 1 })
})

test('child-logger - a dropped record never reads the call attributes', async (t) => {
  const { file, logger } = await createLogger(t, { level: 'WARN' })
  const child = logger.child({ plugin: 'rooms' })
  let reads = 0
  const attributes = () => ({
    get n() {
      return ++reads
    }
  })

  child.debug('below the level', attributes())
  child.info('below the level', attributes())
  child.verboseDebug('verbose is off', attributes())
  child.verboseInfo('verbose is off', attributes())
  logger.mute()
  child.warn('muted', attributes())
  logger.unmute()
  logger.close()
  child.error('closed', attributes())

  t.is(reads, 0)
  t.alike(entries(file), [])
})

test('child-logger - the call attributes come first, so the budget cuts the child ones', async (t) => {
  const { file, logger } = await createLogger(t, { maxBytes: 200 })
  const child = logger.child({ a: 'x'.repeat(300), b: 'y'.repeat(300) })

  child.info('m', { important: 'call detail' })

  const { attributes } = entries(file)[0]
  t.alike(Object.keys(attributes), ['important', 'a', '...'])
  t.is(attributes.important, 'call detail')
  t.is(attributes['...'], '1 more keys')
})

test('child-logger - dev mode prints the child attributes to the console', async (t) => {
  const { logger } = await createLogger(t, { dev: true })
  const child = logger.child({ plugin: 'rooms' })

  const printed = captureConsole(() => {
    child.info('m', { n: 1 })
    child.warn('only body')
  })

  t.alike(printed, [
    ['info', 'm', { n: 1, plugin: 'rooms' }],
    ['warn', 'only body', { plugin: 'rooms' }]
  ])
})

test('child-logger - a muted root drops child records until unmuted', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })

  logger.mute()
  child.info('dropped')
  logger.unmute()
  child.info('kept')

  t.alike(
    entries(file).map((entry) => entry.body),
    ['kept']
  )
})

test('child-logger - a closed root drops child records without throwing', async (t) => {
  const { file, logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })

  child.info('kept')
  logger.close()

  t.execution(() => {
    child.info('dropped')
    child.child({ roomId: 'abc' }).warn('dropped too')
    logger.child({ late: true }).error('made after close')
  })
  t.alike(
    entries(file).map((entry) => entry.body),
    ['kept']
  )
})

test('child-logger - a child cannot close, mute or time the root', async (t) => {
  const { logger } = await createLogger(t)
  const child = logger.child({ plugin: 'rooms' })

  for (const method of ['close', 'mute', 'unmute', 'time', 'timeLog', 'timeEnd']) {
    t.absent(child[method], method)
  }
})

test('child-logger - many children write in order to the one file', async (t) => {
  const { file, logger } = await createLogger(t)
  const count = 1_000

  for (let i = 0; i < count; i++) logger.child({ i }).info('m')

  const written = entries(file)
  t.is(written.length, count)
  t.ok(
    written.every((entry, i) => entry.attributes.i === i),
    'every record in order'
  )
  t.alike(fs.readdirSync(path.dirname(file)), [path.basename(file)], 'no other files')
})
