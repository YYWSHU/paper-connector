import esbuild from "esbuild";
import process from "process";
import builtins from "builtin-modules";

const prod = process.argv[2] === "production";

const ctx = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  external: [
    "obsidian",
    "electron",
    "@electron/remote",
    ...builtins,
  ],
  format: "cjs",
  target: "es2020",
  platform: "node",
  outfile: "dist/main.js",
  sourcemap: prod ? false : "inline",
  minify: prod,
  treeShaking: true,
});

if (prod) {
  await ctx.rebuild();
  process.exit(0);
} else {
  await ctx.watch();
  console.log("Watching for changes...");
}
