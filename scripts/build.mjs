import { cp, mkdir, readdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const publicRoot = new URL("public/", root);
const assets = Object.create(null);

async function collect(folder, prefix = "") {
  for (const entry of await readdir(folder, {withFileTypes:true})) {
    const relative = prefix + "/" + entry.name;
    const source = new URL(encodeURIComponent(entry.name) + (entry.isDirectory() ? "/" : ""), folder);
    if (entry.isDirectory()) await collect(source, relative);
    else if (entry.isFile()) assets[relative] = (await readFile(source)).toString("base64");
  }
}

await collect(publicRoot);
const output = new URL("dist/", root);
await mkdir(new URL("server/", output), {recursive:true});
const worker = await readFile(new URL("worker/index.js", root), "utf8");
const profiles = await readFile(new URL("worker/profiles.js", root), "utf8");
await writeFile(new URL("server/index.js", output), worker + "\n" + profiles + "\nconst ASSETS = " + JSON.stringify(assets) + ";\n");
await cp(new URL(".openai/", root), new URL(".openai/", output), {recursive:true});
await cp(new URL("drizzle/", root), new URL("drizzle/", output), {recursive:true});


