# Hyperlogger

A logger for Node.js and Bare with log levels, timers, structured JSON file output and size-limited rotation.

On Bare, messages are also sent to the system logger. On Node.js that is a no-op, so use `file` or `dev` to see output.

## Install

```sh
npm install hyperlogger
```

## Usage

```js
const Hyperlogger = require('hyperlogger')

const logger = new Hyperlogger({ file: './app.log', level: 'DEBUG' })

logger.info('Starting download', { file: 'example.txt' })

logger.time('download')
// ...
logger.timeEnd('download') // download: 12.345ms

logger.close()
```

## API

#### `const logger = new Hyperlogger([options])`

Make a new logger.

`options` include:

```js
{
  level: 'INFO', // minimum severity: 'DEBUG', 'INFO', 'WARN' or 'ERROR'
  file: undefined, // write newline-delimited JSON records to this path
  maxTotalSize: 104_857_600, // bytes shared by the file and its rotated copies (at least 10)
  maxDepth: 6, // how deep attributes are copied (whole number, 1 to 100)
  maxBytes: 262_144, // approximate size limit for one record's attributes (whole number, 1 to 2 MiB)
  dev: false, // also print to the console
  verbose: false // enable verboseDebug and verboseInfo
}
```

Invalid options throw a `RangeError`. The folder for `file` must already exist.

#### `logger.debug(...args)`

#### `logger.info(...args)`

#### `logger.warn(...args)`

#### `logger.error(...args)`

Log at that severity. Messages below `level` are ignored.

Each argument is formatted the way `console.log` shows it on its own, and the results are joined with spaces. Placeholders like `%s` are not substituted. An argument that can't be formatted becomes `'[Format Failure]'`.

If the last argument is a plain object, it is stored as the record's `attributes` rather than in the message. Attributes are not sent to the system logger.

```js
logger.info('Connected to', 'peer', { peerId: 'abc' })
logger.error('Download failed', err) // the message includes the stack trace
```

Each call appends one record to `file`:

```js
{
  timeUnixNano: '1796036753095000000', // millisecond precision
  observedTimeUnixNano: '1796036753095000000',
  severityNumber: 9,
  severityText: 'INFO',
  body: 'Connected to peer',
  attributes: { peerId: 'abc' }
}
```

##### Attributes

Attributes are copied to JSON-safe values. The object passed in is not changed.

- Dates become ISO strings and URLs their `href`. Bigints, symbols, non-finite numbers, `undefined` and functions become strings such as `'42'`, `'Symbol(id)'`, `'NaN'`, `'[Undefined]'` and `'[Function]'`.
- Errors become `{ name, message, stack }`, plus `code` and `cause` if they have them.
- Plain objects, arrays and class instances are copied by their own enumerable keys. A class instance with no such keys becomes its class name, such as `'[Promise]'`.
- Maps, Sets and binary values become previews of up to 32 entries or bytes.
- Circular references, values deeper than `maxDepth` and throwing getters become `'[Circular]'`, `'[MaxDepth]'` and `'[Unserializable]'`.
- Strings over 10,000 characters, keys over 1,000 characters and arrays over 100 items are cut, ending with a marker such as `'... 5 more items'`.
- Once a record reaches `maxBytes`, the remaining array items become `'... N more items'` and the remaining object keys become `'...': 'N more keys'`.

#### `logger.verboseDebug(...args)`

#### `logger.verboseInfo(...args)`

Like `debug` and `info`, but only when `verbose` is set.

#### `const child = logger.child(attributes)`

Make a logger that adds `attributes` to every record it writes. Its records go through `logger`, so they share its file, `level`, `verbose` and mute setting, and stop when it closes.

```js
const rooms = logger.child({ plugin: 'rooms' })
const room = rooms.child({ roomId: 'abc' })

room.info('Opened', { ms: 140 }) // attributes: { ms: 140, plugin: 'rooms', roomId: 'abc' }
room.info('Moved', { roomId: 'xyz' }) // attributes: { roomId: 'xyz', plugin: 'rooms' }
```

A child has `debug`, `info`, `warn`, `error`, `verboseDebug`, `verboseInfo` and `child`. Closing, muting and timers stay with `logger`.

`attributes` must be a plain object, otherwise a `TypeError` is thrown. They are normalised like any other attributes. A call's own attributes win over the child's and come first in the record, so `maxBytes` cuts the child's first. A nested child's attributes win over its parent's.

#### `logger.time(label)`

Start a timer, replacing any timer with the same label.

#### `logger.timeLog(label, ...args)`

Log the elapsed time at INFO, followed by `args`. Unknown labels are ignored.

#### `logger.timeEnd(label, ...args)`

Same as `timeLog`, then stop the timer.

#### `logger.mute()`

#### `logger.unmute()`

Stop or resume all output.

#### `logger.close()`

Close the logger and its file. Later calls on the logger are ignored.

#### `const stream = Hyperlogger.readLogs(file)`

Make a [streamx](https://github.com/mafintosh/streamx) readable stream of the records in `file` and its rotated copies, oldest first. Lines that aren't JSON objects are skipped. No logger is needed.

```js
for await (const record of Hyperlogger.readLogs('./app.log')) {
  console.log(record.severityText, record.body)
}
```

The files are read as they were when the stream started. They stay open until the stream ends or is destroyed. If a file can't be read, the stream errors, possibly after some records have been returned.

#### `const records = Hyperlogger.parseLogs(text)`

Parse newline-delimited log text into an array of records, skipping lines that aren't JSON objects. Use `readLogs` for files.

#### `Hyperlogger.LEVELS`

`{ DEBUG: 5, INFO: 9, WARN: 13, ERROR: 17 }`

## Rotation

Writes are synchronous. The live file and up to 9 rotated copies (`file.1` to `file.9`, oldest last) each get a tenth of `maxTotalSize`, rounded up. When the live file goes over its share, including when a logger starts, it becomes `file.1`, the copies move up one, and anything past `file.9` is deleted.

If rotation fails, for example because the file is open in another program on Windows, the logger keeps appending and retries later. If the file can't be opened at all, records are dropped until it can be reopened. An interrupted rotation can leave a `file.rotating` behind, which is moved into place on the next rotation or start.

Use one logger per file. Two loggers writing the same file will rotate it out from under each other.

## License

Apache-2.0
