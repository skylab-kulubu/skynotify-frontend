/** For tests of what a mail says: a body with its lists written out, and its words. */
import { findActions } from "./go-template";
import { fillSampleValues, type SampleValues } from "./preview";

/** The body with each `{{range .List}}…{{end}}` written out per element, as Go would; fillSampleValues leaves a range as written. */
export function expandRanges(body: string, vars: SampleValues, as: "html" | "text"): string {
  const actions = findActions(body).map(({ start, end }) => ({ start, end, code: body.slice(start, end).replace(/^\{\{-?\s*|\s*-?\}\}$/g, "") }));
  const open = actions.findIndex(({ code }) => /^range\s/.test(code));
  if (open < 0) return body;
  let depth = 0;
  const close = actions.findIndex(({ code }, at) => {
    if (at < open) return false;
    if (/^(if|range|with)\s/.test(code)) depth += 1;
    if (code === "end") depth -= 1;
    return depth === 0;
  });
  const inside = body.slice(actions[open].end, actions[close].start);
  const list = vars[/^range\s+\.(\w+)$/.exec(actions[open].code)![1]] as SampleValues[];
  const written = list.map((element) => fillSampleValues(inside, element, { as })).join("");
  return body.slice(0, actions[open].start) + written + expandRanges(body.slice(actions[close].end), vars, as);
}

/** What a body says, its markup and comments gone. */
export const words = (html: string) =>
  html
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&apos;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:)])/g, "$1");
