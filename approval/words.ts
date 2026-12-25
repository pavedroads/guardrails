// How we say things: names, and lists of names. Everything that a person reads about a yes is put together from here.
export const full = (name: string): string => /-/.test(name) && !/\d/.test(name) ? name.split('-').map(part => part[0]!.toUpperCase() + part.slice(1)).join(' ') : name
export const team = (name: string): string => name[0]!.toUpperCase() + name.slice(1)

export function list(names: string[], word: 'and' | 'or'): string {
  const all = [...new Set(names)]
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${word} ${all.at(-1)}`
}
