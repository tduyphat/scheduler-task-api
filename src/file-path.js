import path from 'node:path';

import { httpError } from './errors.js';

export function resolveWithinBase(baseDir, inputPath) {
  if (typeof inputPath !== 'string' || !inputPath.trim()) {
    throw httpError(400, 'A file path is required.');
  }

  const baseRoot = path.resolve(baseDir);
  const candidate = path.isAbsolute(inputPath) ? path.resolve(inputPath) : path.resolve(baseRoot, inputPath);
  const relative = path.relative(baseRoot, candidate);

  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    throw httpError(400, `File path must stay inside the data directory: ${inputPath}`);
  }

  return candidate;
}
