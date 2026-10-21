/**
 * Utilitários de validação e formatação de telefone e nome para o fluxo de clientes
 */

// Lista de DDDs oficiais válidos no Brasil
const VALIDOS_DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, // SP
  21, 22, 24, // RJ
  27, 28, // ES
  31, 32, 33, 34, 35, 37, 38, // MG
  41, 42, 43, 44, 45, 46, // PR
  47, 48, 49, // SC
  51, 53, 54, 55, // RS
  61, // DF
  62, 64, // GO
  63, // TO
  65, 66, // MT
  67, // MS
  68, // AC
  69, // RO
  71, 73, 74, 75, 77, // BA
  79, // SE
  81, 87, // PE
  82, // AL
  83, // PB
  84, // RN
  85, 88, // CE
  86, 89, // PI
  91, 93, 94, // PA
  92, 97, // AM
  95, // RR
  96, // AP
  98, 99, // MA
]);

/**
 * Remove todos os caracteres não numéricos
 */
export function cleanPhoneNumber(phone: string): string {
  return (phone || '').replace(/\D/g, '');
}

/**
 * Formata um número de telefone com máscara brasileira (XX) XXXXX-XXXX ou (XX) XXXX-XXXX
 */
export function formatPhoneNumber(phone: string): string {
  const digits = cleanPhoneNumber(phone).substring(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7, 11)}`;
}

/**
 * Valida se um telefone brasileiro é válido segundo as regras:
 * 1. Apenas dígitos (10 para fixo ou 11 para celular)
 * 2. DDD válido no Brasil
 * 3. Se 11 dígitos (celular), o primeiro dígito do número deve ser 9
 * 4. Rejeita números com todos os dígitos repetidos (ex: 11111111111, 00000000000)
 */
export function validateBrazilianPhone(phone: string): {
  isValid: boolean;
  cleanPhone: string;
  errorMessage?: string;
} {
  const clean = cleanPhoneNumber(phone);

  if (!clean) {
    return { isValid: false, cleanPhone: '', errorMessage: 'Informe o número de telefone.' };
  }

  // Quantidade de dígitos (10 para fixo, 11 para celular)
  if (clean.length < 10 || clean.length > 11) {
    return {
      isValid: false,
      cleanPhone: clean,
      errorMessage: 'O telefone deve ter DDD + número (10 ou 11 dígitos).',
    };
  }

  // Rejeitar sequências repetidas (ex: 00000000000, 11111111111, etc.)
  const allSame = clean.split('').every((char) => char === clean[0]);
  if (allSame) {
    return {
      isValid: false,
      cleanPhone: clean,
      errorMessage: 'Número de telefone inválido (dígitos repetidos).',
    };
  }

  // Validar DDD
  const ddd = parseInt(clean.substring(0, 2), 10);
  if (!VALIDOS_DDDS.has(ddd)) {
    return {
      isValid: false,
      cleanPhone: clean,
      errorMessage: `DDD (${ddd}) inválido para o Brasil.`,
    };
  }

  // Validação estrita por tipo de telefone (celular vs fixo)
  // No Brasil:
  // - Celular: 11 dígitos, terceiro dígito (primeiro após DDD) DEVE ser 9
  // - Fixo: 10 dígitos, terceiro dígito (primeiro após DDD) DEVE ser 2, 3, 4 ou 5 (nunca 9)
  const thirdDigit = clean.charAt(2);

  if (thirdDigit === '9') {
    // Trata-se de um número de celular
    if (clean.length !== 11) {
      return {
        isValid: false,
        cleanPhone: clean,
        errorMessage: 'Celulares devem conter 11 dígitos (DDD + 9 dígitos).',
      };
    }
  } else {
    // Trata-se de um número de telefone fixo
    if (clean.length !== 10) {
      return {
        isValid: false,
        cleanPhone: clean,
        errorMessage: 'Telefones fixos devem conter 10 dígitos (DDD + 8 dígitos).',
      };
    }
    if (!['2', '3', '4', '5'].includes(thirdDigit)) {
      return {
        isValid: false,
        cleanPhone: clean,
        errorMessage: 'Telefone fixo inválido (número após DDD deve iniciar com 2, 3, 4 ou 5).',
      };
    }
  }

  return { isValid: true, cleanPhone: clean };
}

/**
 * Valida se o nome completo informado contém pelo menos nome e sobrenome
 */
export function validateFullName(name: string): {
  isValid: boolean;
  cleanName: string;
  errorMessage?: string;
} {
  const clean = (name || '').trim().replace(/\s+/g, ' ');

  if (!clean) {
    return { isValid: false, cleanName: '', errorMessage: 'Informe o seu nome completo.' };
  }

  const parts = clean.split(' ').filter((p) => p.length >= 2);

  if (parts.length < 2) {
    return {
      isValid: false,
      cleanName: clean,
      errorMessage: 'Por favor, informe seu nome e sobrenome (ex: João da Silva).',
    };
  }

  return { isValid: true, cleanName: clean };
}
