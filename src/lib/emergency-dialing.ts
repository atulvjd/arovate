export const INDIA_EMERGENCY_NUMBER = '112';
export const INDIA_EMERGENCY_SOURCE = 'https://www.mha.gov.in/emergency-response-support-system-erss';
export const IPHONE_SOS_GUIDE = 'https://support.apple.com/guide/iphone/contact-emergency-services-iph3c99374c/ios';

export function localEmergencyNumber(value: string): string | null {
  const number = value.trim();
  return /^\d{3,8}$/.test(number) ? number : null;
}
