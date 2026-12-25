# guardrails

Ten rules with a test each, and the service that asks for a yes.

The rules are files. The yes is given by a person, with a second factor, on a machine of its own.

**Start with the spec.** [Why and what](openspec/changes/guard-production/proposal.md), [how](openspec/changes/guard-production/design.md), [what is done and what is not](openspec/changes/guard-production/tasks.md). It was written first, and it is what we build against.

This repository belongs to Security. It is one of several that make up [Paved Roads](https://github.com/pavedroads), a small and complete example of a developer platform. Licence: [MIT](LICENSE).

## What is here

| Folder or file | What it holds |
|---|---|
| `rules/` | ten cards, one for each rule: why, the limits that programs read, where it is checked |
| `tests/` | for each rule the cases that every place has to answer the same way |
| `partners/` | which other company may be called by which app, with which data, until when |
| `exceptions/` | which app may wait with which rule, for 30 days at most |
| `build-versions.yaml` | the versions of the shared build whose signature counts |
| `blocked.yaml` | images that start nowhere |
| `check/` | looks at all of these files |

## Try it in five minutes

With Node 26: `npm ci`, then `npm run check`. Write `people: 1` into `rules/sec-03.yaml` and run it again: it says no, and why. `npm test` runs every test.

A change here needs the yes of one person from Security who did not write it.
