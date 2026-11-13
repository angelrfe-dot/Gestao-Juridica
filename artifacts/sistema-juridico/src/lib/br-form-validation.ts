export type BrazilianPersonType = 'individual' | 'company';

function onlyDigits(value: string) {
  return value.replace(/\D/g, '');
}

export function formatBrazilianDocument(value: string, personType: BrazilianPersonType) {
  if (personType === 'individual') {
    const digits = onlyDigits(value).slice(0, 11);
    return digits
      .replace(/^(\d{3})(\d)/, '$1.$2')
      .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, '$1.$2.$3-$4');
  }

  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const body = raw.slice(0, 12);
  const digits = raw.slice(12).replace(/\D/g, '').slice(0, 2);
  const cnpj = body + digits;
  let formatted = cnpj.slice(0, 2);
  if (cnpj.length > 2) formatted += `.${cnpj.slice(2, 5)}`;
  if (cnpj.length > 5) formatted += `.${cnpj.slice(5, 8)}`;
  if (cnpj.length > 8) formatted += `/${cnpj.slice(8, 12)}`;
  if (cnpj.length > 12) formatted += `-${cnpj.slice(12, 14)}`;
  return formatted;
}

export function isValidCpf(value: string) {
  const digits = onlyDigits(value);
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;

  const digit = (numbers: string, firstWeight: number) => {
    let sum = 0;
    for (let i = 0; i < numbers.length; i += 1) sum += Number(numbers[i]) * (firstWeight - i);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };

  const first = digit(digits.slice(0, 9), 10);
  const second = digit(`${digits.slice(0, 9)}${first}`, 11);
  return Number(digits[9]) === first && Number(digits[10]) === second;
}

export function isValidCnpj(value: string) {
  const cnpj = value.toUpperCase().replace(/[.\-/\s]/g, '');
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(\d)\1{13}$/.test(cnpj)) return false;

  const values = Array.from(cnpj.slice(0, 12), (character) => character.charCodeAt(0) - 48);
  const calculateDigit = (numbers: number[], weights: number[]) => {
    const sum = numbers.reduce((total, number, index) => total + number * weights[index], 0);
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = calculateDigit(values, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = calculateDigit([...values, first], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return Number(cnpj[12]) === first && Number(cnpj[13]) === second;
}

export function isValidBrazilianDocument(value: string, personType: BrazilianPersonType) {
  return personType === 'individual' ? isValidCpf(value) : isValidCnpj(value);
}

export function formatBrazilianPhone(value: string) {
  let digits = onlyDigits(value);
  const startsWithPlus = value.trimStart().startsWith('+');
  const isTypingCountryCode = startsWithPlus && digits.length <= 2 && '55'.startsWith(digits);
  if (isTypingCountryCode) return `+${digits}`;

  const international = (startsWithPlus && digits.startsWith('55')) || (digits.length > 11 && digits.startsWith('55'));
  if (international && digits.startsWith('55')) digits = digits.slice(2);
  digits = digits.slice(0, 11);

  const prefix = international ? '+55 ' : '';
  if (digits.length <= 2) return digits ? `${prefix}(${digits}` : prefix.trim();
  const area = digits.slice(0, 2);
  const subscriber = digits.slice(2);
  if (subscriber.length <= 4) return `${prefix}(${area}) ${subscriber}`;
  if (digits.length <= 10) return `${prefix}(${area}) ${subscriber.slice(0, 4)}-${subscriber.slice(4)}`;
  return `${prefix}(${area}) ${subscriber.slice(0, 5)}-${subscriber.slice(5)}`;
}

export function isValidBrazilianPhone(value: string) {
  let digits = onlyDigits(value);
  if (((value.trimStart().startsWith('+') && digits.startsWith('55')) || digits.length > 11) && digits.startsWith('55')) digits = digits.slice(2);
  return /^[1-9]\d(?:[2-9]\d{7}|9\d{8})$/.test(digits) && !/^(\d)\1+$/.test(digits);
}

export function isValidBrazilianEmail(value: string) {
  const email = value.trim();
  return email.length <= 190 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
}
