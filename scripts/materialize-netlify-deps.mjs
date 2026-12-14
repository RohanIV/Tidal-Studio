/**
 * pnpm hoists dependencies as junctions on Windows; Netlify's function zip omits
 * junction targets. Copy each package (and its dependency tree) into node_modules
 * as real files.
 */
import { execSync } from 'child_process'
import { access, readdir } from 'fs/promises'
import { readFile } from 'fs/promises'
import { cp, realpath, rm } from 'fs/promises'
import { createRequire } from 'module'
import path from 'path'
import { fileURLToPath } from 'url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(path.join(root, 'package.json'))

const ROOT_PACKAGES = ['@netlify/identity', '@netlify/database', '@netlify/blobs']

try {
  await access(path.join(root, 'node_modules/@netlify/identity/package.json'))
} catch {
  execSync('pnpm install --frozen-lockfile --force', { cwd: root, stdio: 'inherit' })
}

async function findPnpmPackageDir(name) {
  const pnpmDir = path.join(root, 'node_modules', '.pnpm')
  const prefix = name.startsWith('@')
    ? `@${name.slice(1).replace('/', '+')}@`
    : `${name}@`
  const entries = await readdir(pnpmDir, { withFileTypes: true })
  const folder = entries.find((e) => e.isDirectory() && e.name.startsWith(prefix))
  if (!folder) throw new Error(`pnpm store folder not found for ${name}`)
  return path.join(pnpmDir, folder.name, 'node_modules', ...name.split('/'))
}

async function resolvePackageDir(name, paths = [root]) {
  try {
    return await findPnpmPackageDir(name)
  } catch {
    const entry = require.resolve(name, { paths })
    let dir = path.dirname(entry)
    while (dir !== root && dir !== path.dirname(dir)) {
      const candidate = path.join(dir, 'package.json')
      try {
        const data = JSON.parse(await readFile(candidate, 'utf8'))
        if (data.name === name) return dir
      } catch {
        // keep walking up
      }
      dir = path.dirname(dir)
    }
    throw new Error(`Could not locate package root for ${name}`)
  }
}

async function materializePackage(name, seen = new Set(), paths = [root]) {
  if (seen.has(name)) return
  seen.add(name)

  const srcDir = await realpath(await resolvePackageDir(name, paths))
  const destDir = path.join(root, 'node_modules', ...name.split('/'))
  await rm(destDir, { recursive: true, force: true })
  await cp(srcDir, destDir, { recursive: true, verbatimSymlinks: false })

  const pkg = JSON.parse(await readFile(path.join(destDir, 'package.json'), 'utf8'))
  const deps = { ...(pkg.dependencies ?? {}), ...(pkg.optionalDependencies ?? {}) }
  const childPaths = [srcDir, root]
  for (const dep of Object.keys(deps)) {
    try {
      await materializePackage(dep, seen, childPaths)
    } catch (err) {
      console.warn(`materialize-netlify-deps: skip ${dep} (${err.message})`)
    }
  }
}

for (const name of ROOT_PACKAGES) {
  await materializePackage(name)
  console.log(`materialize-netlify-deps: copied tree for ${name}`)
}