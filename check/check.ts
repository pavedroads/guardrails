// node check/check.ts [FOLDER]: looks at the rules, the lists, the partners and the exceptions. Ends with 3 when something is wrong.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { problems } from './files.ts'

const root = process.argv[2] ?? join(import.meta.dirname, '..')
const files = new Map<string, string>()
for (const path of ['build-versions.yaml', 'blocked.yaml', ...['rules', 'tests', 'partners', 'exceptions'].flatMap(folder => readdirSync(join(root, folder)).map(file => `${folder}/${file}`))]) files.set(path, readFileSync(join(root, path), 'utf8'))
const wrong = problems(files)
for (const line of wrong) console.log(line)
console.log(wrong.length ? `${wrong.length} to mend` : `${files.size} files, nothing to mend`)
process.exitCode = wrong.length ? 3 : 0
