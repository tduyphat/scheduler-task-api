import nodemailer from 'nodemailer';

export function createMailTransport(config) {
  if (config?.smtp?.host) {
    return nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port ?? 587,
      secure: Boolean(config.smtp.secure),
      auth: config.smtp.user && config.smtp.pass ? { user: config.smtp.user, pass: config.smtp.pass } : undefined
    });
  }

  return nodemailer.createTransport({
    jsonTransport: true
  });
}
