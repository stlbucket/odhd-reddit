#!/usr/bin/env node
// Validate and inspect a glTF binary (.glb) for the asset import: the Khronos glTF validator's
// report and glTF Transform's inspect stats, as one JSON object on stdout. Weld's asset import
// (`weld assets import`, the engine_import stage) runs it on every optimized model and checks
// the stats against .weld/budgets.json `assets`; you can run it on any model yourself.
//
//   node scripts/gltf-check.mjs public/assets/Lantern/SM_Lantern.glb
//
// Output: {"validator": {errors, warnings, infos, hints, messages[{code, message, severity,
// pointer}]}, "stats": {triangles, vertices, meshes, materials, textures, maxTexturePx, bytes}}.
// Exit 0 when it ran (even with validator errors: the caller decides), 1 when it couldn't.
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { inspect } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import validator from 'gltf-validator';

const SEVERITY = ['error', 'warning', 'info', 'hint'];

/** The validator's report, trimmed to counts and the first 50 messages (errors first). */
export async function validate(bytes) {
  const report = await validator.validateBytes(new Uint8Array(bytes), { maxIssues: 500, writeTimestamp: false });
  const issues = report.issues ?? {};
  const messages = (issues.messages ?? [])
    .map((m) => ({ code: m.code, message: m.message, severity: SEVERITY[m.severity] ?? 'info', pointer: m.pointer ?? null }))
    .sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity))
    .slice(0, 50);
  return {
    errors: issues.numErrors ?? 0,
    warnings: issues.numWarnings ?? 0,
    infos: issues.numInfos ?? 0,
    hints: issues.numHints ?? 0,
    messages,
  };
}

/** Totals from glTF Transform's inspect report (meshes are counted once per mesh, not per instance). */
export function stats(report, bytes) {
  const meshes = report.meshes.properties;
  const textures = report.textures.properties;
  const side = (t) => Math.max(...(t.resolution ?? '0x0').split('x').map((n) => Number(n) || 0));
  return {
    triangles: meshes.reduce((n, m) => n + (m.glPrimitives ?? 0), 0),
    vertices: meshes.reduce((n, m) => n + (m.vertices ?? 0), 0),
    meshes: meshes.length,
    materials: report.materials.properties.length,
    textures: textures.length,
    maxTexturePx: textures.reduce((n, t) => Math.max(n, side(t)), 0),
    bytes,
  };
}

export async function check(path) {
  const bytes = readFileSync(path);
  await MeshoptDecoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.readBinary(new Uint8Array(bytes));
  return { validator: await validate(bytes), stats: stats(inspect(doc), bytes.length) };
}

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error('usage: node scripts/gltf-check.mjs <model.glb>');
    process.exit(1);
  }
  try {
    console.log(JSON.stringify(await check(path)));
  } catch (e) {
    console.error(`gltf-check: ${path}: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

// Run as a script (realpath: a symlinked temp or home dir must still match).
if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) await main();
