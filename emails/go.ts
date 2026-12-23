/**
 * Go template actions, written as strings so JSX does not swallow the braces.
 *
 * `{{.Name}}` in a .tsx file has to be `{v("Name")}`, otherwise JSX reads the
 * outer braces as an expression. Keeping the actions behind these helpers also
 * means a typo shows up in one place rather than in twenty templates.
 */
export const v = (name: string) => `{{.${name}}}`;

/** `{{.Name}}` cut at 60 characters with a `…`: an inbox title over 200 leaves the person without the item. */
export const short = (name: string) => {
  const cut = `printf \`%.60s\` .${name}`;
  return `{{${cut}}}{{if ne (${cut}) .${name}}}…{{end}}`;
};

export const ifSet = (name: string) => `{{if .${name}}}`;

export const ifNotSet = (name: string) => `{{if not .${name}}}`;

/** `{{if eq .Name `a` `b`}}`: true when the variable is any of the values. */
export const ifEq = (name: string, ...values: [string, ...string[]]) => `{{if eq .${name} ${values.map((value) => `\`${value}\``).join(" ")}}}`;

export const elseBranch = "{{else}}";

/** `{{else if eq .Name `value`}}` — the chain Go templates use in place of a switch. */
export const elseIfEq = (name: string, value: string) => `{{else if eq .${name} \`${value}\`}}`;

/** `{{range .Name}}`: what follows up to `end` repeats per element, with dot bound to the element. */
export const rangeOver = (name: string) => `{{range .${name}}}`;

export const end = "{{end}}";

/** `{{if .X}}a{{else}}b{{end}}` as one string, for attributes and subjects. */
export const cond = (name: string, whenSet: string, otherwise = "") =>
  `${ifSet(name)}${whenSet}${elseBranch}${otherwise}${end}`;

/** `A, B, C`: the Title of each element of a list field, joined with commas. */
export const joinTitles = (name: string) => `{{range $i, $s := .${name}}}{{if $i}}, {{end}}{{$s.Title}}{{end}}`;
