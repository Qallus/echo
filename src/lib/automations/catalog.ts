import { BLOCKS, BLOCK_TYPES, CHANNELS, MERGE_FIELDS, type Field } from "./blocks.ts";
import { RULE_FIELDS, RULE_OPS, defaultConfig, type Scope } from "./schema.ts";

// The block catalog as text (Build with AI's prompt) and as data (the
// connector's automation_blocks tool, later). Made from the registry, so new
// blocks show up here on their own.

const fieldText = (f: Field): string => {
  switch (f.kind) {
    case "select": return `${f.key}: one of ${f.options.map(([v]) => JSON.stringify(v)).join("|")}`;
    case "number": return `${f.key}: number ${f.min}-${f.max}`;
    case "toggle": return `${f.key}: true|false`;
    case "pick": return `${f.key}: id of a ${f.source}${f.required ? " (required)" : ""} or ""`;
    case "tags": return `${f.key}: ["tag", ...]`;
    case "list": return f.item === "rule"
      ? `${f.key}: [{"out":"id","label":"...","field":${RULE_FIELDS.map(([v]) => JSON.stringify(v)).join("|")},"name":"(saved value name, for field var)","op":${RULE_OPS.map(([v]) => JSON.stringify(v)).join("|")},"value":"..."}] (${f.min}-${f.max})`
      : f.item === "branch" ? `${f.key}: [{"out":"a","label":"A","percent":50}, ...] percents add up to 100`
      : `${f.key}: [{"out":"id","label":"Interested","hint":"what this reply looks like"}] (${f.min}-${f.max})`;
    default: return `${f.key}: text${f.required ? " (required)" : ""}${f.merge ? " (merge fields ok)" : ""}`;
  }
};

export function catalogText(scope: Scope): string {
  const lines: string[] = [];
  for (const ch of CHANNELS) {
    const types = BLOCK_TYPES.filter((t) => BLOCKS[t].channel === ch.id && (scope === "staff" || !("admin" in BLOCKS[t] && BLOCKS[t].admin)));
    if (!types.length) continue;
    lines.push(`\n${ch.title}:`);
    for (const t of types) {
      const b = BLOCKS[t];
      const outs = b.outs.map(([o]) => o);
      const dyn = b.fields.some((f) => f.kind === "list") ? " plus one output per list row (its out id)" : "";
      lines.push(`- "${t}" (${b.label}: ${b.description}). Config: {${b.fields.map(fieldText).join("; ")}}. Outputs: ${outs.length ? outs.join(", ") : "none"}${dyn}.`);
    }
  }
  lines.push(`\nMerge fields: ${MERGE_FIELDS.join(" ")}`);
  return lines.join("\n");
}

/** The catalog as data, for connectors and docs. */
export function catalogData(scope: Scope) {
  return BLOCK_TYPES.filter((t) => scope === "staff" || !("admin" in BLOCKS[t] && BLOCKS[t].admin)).map((t) => ({
    type: t, label: BLOCKS[t].label, channel: BLOCKS[t].channel, description: BLOCKS[t].description,
    outputs: BLOCKS[t].outs.map(([id, label]) => ({ id, label })), fields: BLOCKS[t].fields, defaults: defaultConfig(t),
  }));
}
