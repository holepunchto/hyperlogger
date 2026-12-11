const { UNSERIALIZABLE, isPlainObject } = require('./utils')

// adds its attributes to every record and writes through the root logger
// owns nothing: close, mute and the timers stay with the root
module.exports = class ChildLogger {
  constructor(parent, attributes) {
    if (!isPlainObject(attributes)) throw new TypeError('Child attributes must be a plain object')

    // a child of a child writes straight to the root, carrying both sets of attributes
    this._root = parent instanceof ChildLogger ? parent._root : parent
    this._attributes = { ...parent._attributes, ...copy(attributes) }
  }

  child(attributes) {
    return new ChildLogger(this, attributes)
  }

  debug(...args) {
    if (!this._root._enabled('DEBUG')) return
    this._root.debug(...withAttributes(args, this._attributes))
  }

  verboseDebug(...args) {
    if (!this._root._verbose || !this._root._enabled('DEBUG')) return
    this._root.verboseDebug(...withAttributes(args, this._attributes))
  }

  info(...args) {
    if (!this._root._enabled('INFO')) return
    this._root.info(...withAttributes(args, this._attributes))
  }

  verboseInfo(...args) {
    if (!this._root._verbose || !this._root._enabled('INFO')) return
    this._root.verboseInfo(...withAttributes(args, this._attributes))
  }

  warn(...args) {
    if (!this._root._enabled('WARN')) return
    this._root.warn(...withAttributes(args, this._attributes))
  }

  error(...args) {
    if (!this._root._enabled('ERROR')) return
    this._root.error(...withAttributes(args, this._attributes))
  }
}

function withAttributes(args, attributes) {
  const last = args[args.length - 1]
  if (!isPlainObject(last)) return [...args, attributes]
  return [...args.slice(0, -1), { ...attributes, ...copy(last) }]
}

// reads a getter that throws as the placeholder, like normalise does
// fromEntries keeps a '__proto__' key as data instead of setting the prototype
function copy(value) {
  return Object.fromEntries(Object.keys(value).map((key) => [key, read(value, key)]))
}

function read(value, key) {
  try {
    return value[key]
  } catch {
    return UNSERIALIZABLE
  }
}
