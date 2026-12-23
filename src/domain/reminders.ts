export type ReminderLanguage = 'en' | 'gu' | 'hi';

export function buildPaymentReminderMessage(params: {
  language: ReminderLanguage;
  partyName: string;
  amountFormatted: string;
  businessName: string;
}): string {
  const name = params.partyName.trim() || 'Customer';
  const biz = params.businessName.trim() || 'our store';
  const amt = params.amountFormatted;

  switch (params.language) {
    case 'gu':
      return `નમસ્તે ${name}, ${biz} માં તમારા ${amt} બાકી છે. કૃપા કરીને અનુકૂળ સમયે ચુકવણી કરશો. આભાર.`;
    case 'hi':
      return `नमस्ते ${name}, ${biz} में आपके ${amt} बकाया हैं। कृपया सुविधा अनुसार भुगतान करें। धन्यवाद।`;
    default:
      return `Hello ${name}, ${amt} is outstanding with ${biz}. Please make the payment when convenient. Thank you.`;
  }
}
