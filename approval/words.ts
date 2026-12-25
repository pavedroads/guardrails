// How we say things: names, and lists of names. Everything that a person reads about a yes is put together from here.
export const full = (name: string): string => /-/.test(name) && !/\d/.test(name) ? name.split('-').map(part => part[0]!.toUpperCase() + part.slice(1)).join(' ') : name
export const team = (name: string): string => name[0]!.toUpperCase() + name.slice(1)

export function list(names: string[], word: 'and' | 'or'): string {
  const all = [...new Set(names)]
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${word} ${all.at(-1)}`
}

/** Whom an issue calls, where everybody can read it. Nobody can call an invented person, so it says who is one, and who reads it when all of them are. */
export function inPublic(names: string[], invented: string[], put: (names: string[]) => string): string {
  if (!names.length || !names.every(n => invented.includes(n))) return put(names.map(n => invented.includes(n) ? `${n} (invented)` : n))
  return `${put(names)} (${names.length > 2 ? 'all ' : names.length > 1 ? 'both ' : ''}invented, the owner reads this)`
}
