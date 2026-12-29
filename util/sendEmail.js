// Envio de e-mails da API (código de ativação e de redefinição de senha).
// Variáveis: SMTP_HOST, SMTP_USER, SMTP_PASSWORD (obrigatórias), SMTP_PORT (padrão 465),
// SMTP_FROM_NAME (padrão "Braz Taxi"), SMTP_FROM (padrão: o próprio SMTP_USER).
//
// Os e-mails são HTML (templates/emails/*.html) com o logo embutido (cid:logo@braztaxi) e uma versão em texto
// para apps de e-mail simples. O código vai também no ASSUNTO, para aparecer na notificação do celular.
// O envio não bloqueia a resposta da API: se falhar, o erro vai para o log (Render > Logs) com o destinatário.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

// uma única conexão (pool) reaproveitada em todos os envios
let transporter;
const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT || 465);
    transporter = nodemailer.createTransport({
      pool: true,
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 465 = TLS direto; 587 = STARTTLS
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASSWORD,
      },
    });
  }
  return transporter;
};

const escapeHtml = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const renderTemplate = (name, variables = {}) => {
  let html = fs.readFileSync(new URL(`../templates/emails/${name}.html`, import.meta.url), 'utf8');
  for (const [key, value] of Object.entries(variables)) html = html.replaceAll(`{{${key}}}`, escapeHtml(value));
  return html;
};

// logo anexado e embutido no HTML: aparece sem depender de imagem hospedada em site
const LOGO_ATTACHMENT = {
  filename: 'braz-taxi.png',
  path: fileURLToPath(new URL('../templates/emails/logo-email.png', import.meta.url)),
  cid: 'logo@braztaxi',
};

const send = ({ to, subject, html, text }) => {
  const from = `"${process.env.SMTP_FROM_NAME || 'Braz Taxi'}" <${process.env.SMTP_FROM || process.env.SMTP_USER}>`;
  return getTransporter()
    .sendMail({ from, to, subject, html, text, attachments: [LOGO_ATTACHMENT] })
    .then((info) => {
      console.log(`E-mail enviado para ${to}: ${info.response}`);
      return info;
    })
    .catch((error) => {
      // não derruba a API nem a requisição; fica registrado para investigar quem não recebeu
      console.error(`Falha ao enviar e-mail para ${to} (${subject}):`, error.message);
      return null;
    });
};

// minutos de validade do código de redefinição (o mesmo prazo usado nos controllers)
export const RESET_CODE_MINUTES = 15;

export const sendVerificationEmail = (to, code) =>
  send({
    to,
    subject: `${code} é o seu código de ativação Braz Taxi`,
    html: renderTemplate('verify-email', { CODE: code }),
    text:
      `Seu código de ativação Braz Taxi é: ${code}\n\n` +
      'Digite este código no aplicativo para ativar a sua conta e começar a pedir corridas.\n' +
      'Se você não criou uma conta no Braz Taxi, ignore este e-mail.\n\n' +
      'Esta é uma mensagem automática, não é necessário respondê-la.\nEquipe Braz Taxi',
  });

export const sendResetPasswordEmail = (to, code) =>
  send({
    to,
    subject: `${code} é o seu código para redefinir a senha – Braz Taxi`,
    html: renderTemplate('reset-password', { CODE: code, MINUTES: RESET_CODE_MINUTES }),
    text:
      `Seu código para redefinir a senha do Braz Taxi é: ${code}\n\n` +
      `Ele vale por ${RESET_CODE_MINUTES} minutos e só pode ser usado uma vez.\n` +
      'Se você não pediu para trocar a senha, ignore este e-mail. Sua senha continua a mesma.\n\n' +
      'Esta é uma mensagem automática, não é necessário respondê-la.\nEquipe Braz Taxi',
  });
