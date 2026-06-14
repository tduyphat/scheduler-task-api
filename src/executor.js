import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { httpError } from './errors.js';
import { renderTemplate } from './domain.js';
import { resolveWithinBase } from './file-path.js';

function summarizeContent(content) {
  const text = String(content);
  return {
    size: Buffer.byteLength(text, 'utf8'),
    preview: text.slice(0, 250)
  };
}

function normalizeFilesList(files) {
  return files.map((entry, index) => {
    if (typeof entry === 'string') {
      return { path: entry, alias: path.basename(entry), index };
    }

    if (entry && typeof entry === 'object') {
      const filePath = entry.path ?? entry.filePath;
      if (typeof filePath !== 'string' || !filePath.trim()) {
        throw httpError(400, `files[${index}] must include a path.`);
      }

      return {
        path: filePath,
        alias: typeof entry.alias === 'string' && entry.alias.trim() ? entry.alias.trim() : path.basename(filePath),
        index
      };
    }

    throw httpError(400, `files[${index}] must be a string or an object.`);
  });
}

export function createTaskExecutor(options = {}) {
  const dataDir = options.dataDir ?? path.resolve(process.cwd(), 'data');
  const mailTransport = options.mailTransport;
  const mailFrom = options.mailFrom ?? 'noreply@example.com';

  async function executeReadFile(payload) {
    const filePath = resolveWithinBase(dataDir, payload.path ?? payload.filePath);
    const content = await readFile(filePath, 'utf8');
    return {
      type: 'READ_FILE',
      filePath,
      ...summarizeContent(content),
      content
    };
  }

  async function executeImportFiles(payload) {
    const files = normalizeFilesList(payload.files ?? []);
    const imported = [];

    for (const file of files) {
      const filePath = resolveWithinBase(dataDir, file.path);
      const content = await readFile(filePath, 'utf8');
      imported.push({
        alias: file.alias,
        filePath,
        ...summarizeContent(content)
      });
    }

    return {
      type: 'IMPORT_FILES',
      count: imported.length,
      files: imported
    };
  }

  async function executeTemplateFill(payload) {
    const rendered = renderTemplate(payload.template, payload.data ?? {});
    return {
      type: 'TEMPLATE_FILL',
      rendered,
      templateLength: payload.template.length,
      renderedLength: rendered.length
    };
  }

  async function executeSendEmail(payload) {
    if (!mailTransport) {
      throw httpError(500, 'Mail transport is not configured.');
    }

    const recipients = Array.isArray(payload.to) ? payload.to : [payload.to];
    const info = await mailTransport.sendMail({
      from: payload.from ?? mailFrom,
      to: recipients,
      cc: payload.cc,
      bcc: payload.bcc,
      subject: payload.subject,
      text: payload.body,
      html: payload.html ?? undefined,
      attachments: Array.isArray(payload.attachments) ? payload.attachments : undefined
    });

    return {
      type: 'SEND_EMAIL',
      messageId: info.messageId ?? null,
      accepted: info.accepted ?? [],
      rejected: info.rejected ?? [],
      envelope: info.envelope ?? null
    };
  }

  return {
    async execute(schedule) {
      const payload = schedule.payload ?? {};

      switch (schedule.taskType) {
        case 'READ_FILE':
          return executeReadFile(payload);
        case 'IMPORT_FILES':
          return executeImportFiles(payload);
        case 'TEMPLATE_FILL':
          return executeTemplateFill(payload);
        case 'SEND_EMAIL':
          return executeSendEmail(payload);
        default:
          throw httpError(400, `Unsupported task type: ${schedule.taskType}`);
      }
    }
  };
}
