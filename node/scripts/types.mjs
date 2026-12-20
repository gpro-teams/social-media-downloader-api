#!/usr/bin/env node
// Writes types.d.ts from the API's OpenAPI document: one interface per schema.
//   node scripts/types.mjs [https://api.fetchpan.com/v1/openapi.json]
import { writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

const source = process.argv[2] ?? "https://api.fetchpan.com/v1/openapi.json"
const spec = source.startsWith("http") ? await (await fetch(source)).json() : JSON.parse(await (await import("node:fs/promises")).readFile(source, "utf8"))

function type(schema) {
  if (!schema) return "unknown"
  if (schema.$ref) return schema.$ref.split("/").pop()
  if (schema.const !== undefined) return JSON.stringify(schema.const)
  if (schema.enum) return schema.enum.map((v) => JSON.stringify(v)).join(" | ")
  if (schema.anyOf || schema.oneOf) return [...new Set((schema.anyOf ?? schema.oneOf).map(type))].join(" | ")
  switch (schema.type) {
    case "string": return "string"
    case "integer": case "number": return "number"
    case "boolean": return "boolean"
    case "null": return "null"
    case "array": return `Array<${type(schema.items)}>`
    case "object":
      if (schema.properties) return `{ ${Object.entries(schema.properties).map(([k, v]) => `${k}${(schema.required ?? []).includes(k) ? "" : "?"}: ${type(v)}`).join("; ")} }`
      return schema.additionalProperties && schema.additionalProperties !== true ? `Record<string, ${type(schema.additionalProperties)}>` : "Record<string, unknown>"
    default: return "unknown"
  }
}

const doc = (text, indent = "") => text ? `${indent}/** ${text.replace(/\*\//g, "*\\/").replace(/\s*\n\s*/g, " ")} */\n` : ""
let out = `// Generated from ${source} (API ${spec.info.version}) by scripts/types.mjs. Do not edit by hand.\n\n`
for (const [name, schema] of Object.entries(spec.components.schemas)) {
  out += doc(schema.description)
  if (schema.properties) {
    out += `export interface ${name} {\n`
    for (const [key, prop] of Object.entries(schema.properties)) {
      out += doc(prop.description, "  ")
      out += `  ${key}${(schema.required ?? []).includes(key) ? "" : "?"}: ${type(prop)}\n`
    }
    out += "}\n\n"
  } else {
    out += `export type ${name} = ${type(schema)}\n\n`
  }
}
await writeFile(fileURLToPath(new URL("../types.d.ts", import.meta.url)), out)
console.log(`types.d.ts: ${Object.keys(spec.components.schemas).length} schemas from API ${spec.info.version}`)
