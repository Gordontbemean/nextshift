#!/usr/bin/env node
const major = Number(process.versions.node.split('.')[0])
if (major < 20) {
  console.log(`nextshift needs Node.js 20 or newer, this is ${process.versions.node}. Get it from https://nodejs.org\nFAILED`)
  process.exit(1)
}
const { main } = await import('../src/cli.js')
process.exitCode = await main(process.argv.slice(2))
