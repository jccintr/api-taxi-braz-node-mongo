// E-mail sempre sem espaços nas pontas e em minúsculas, no cadastro e em toda busca por e-mail.
// Assim "Maria@Gmail.com " e "maria@gmail.com" são a mesma conta.
// Valor que não é texto (ex.: objeto {"$ne": null} vindo no corpo da requisição) vira '' e não encontra ninguém.
export const normalizeEmail = (email) => (typeof email === 'string' ? email.trim().toLowerCase() : '');
