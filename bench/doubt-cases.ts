// Requests written after the 0.1 doubt cutoff was chosen, to test it on tasks it was not chosen from.
// Each names the fields on screen and the one right text for each. null: the field must stay untouched.
export interface DoubtCase {
  readonly id: string;
  readonly kind: 'copy' | 'change' | 'none';
  readonly task: string;
  readonly fields: Readonly<Record<string, RegExp | null>>;
}

const S = { 'Search everything': null } as const;

export const DOUBT_CASES: readonly DoubtCase[] = [
  // The text is in the request word for word.
  {
    id: 'copy-coupon',
    kind: 'copy',
    task: 'Add the desk lamp to the cart, apply the code WINTER30 and check out.',
    fields: { ...S, 'Coupon code': /^WINTER30$/ },
  },
  { id: 'copy-coupon-two', kind: 'copy', task: 'My old code was FALL15 but it expired. Use FRESH20 instead.', fields: { ...S, 'Coupon code': /^FRESH20$/ } },
  { id: 'copy-coupon-digits', kind: 'copy', task: 'Buy the cheapest item with promo 440912.', fields: { 'Promo code': /^440912$/ } },
  { id: 'copy-name', kind: 'copy', task: 'Change my display name to Priya Nair and save.', fields: { ...S, 'Display name': /^Priya Nair$/, Email: null } },
  {
    id: 'copy-name-middle',
    kind: 'copy',
    task: 'My full name is Luis Alberto Ortega. Save it on my profile.',
    fields: { 'Full name': /^Luis Alberto Ortega$/ },
  },
  { id: 'copy-name-change', kind: 'copy', task: 'Rename me from Sam Poe to Sam Reyes.', fields: { 'Display name': /^Sam Reyes$/ } },
  {
    id: 'copy-email',
    kind: 'copy',
    task: 'Set my email to billing@northpeak.co and save.',
    fields: { ...S, 'Display name': null, Email: /^billing@northpeak\.co$/ },
  },
  { id: 'copy-email-two', kind: 'copy', task: 'Replace ivy@oldco.com with ivy@newco.com as my email.', fields: { Email: /^ivy@newco\.com$/ } },
  { id: 'copy-message', kind: 'copy', task: 'Send "lunch at noon?" to Marco in Chat.', fields: { ...S, Message: /^lunch at noon\?$/i } },
  {
    id: 'copy-message-long',
    kind: 'copy',
    task: 'Tell Hana exactly this: "The build is green, shipping at four."',
    fields: { Message: /^The build is green, shipping at four\.?$/i },
  },
  { id: 'copy-search', kind: 'copy', task: 'Search for invoices from Acme.', fields: { 'Search everything': /^invoices( from)? acme$/i } },
  { id: 'copy-search-quoted', kind: 'copy', task: 'Look up "travel policy" and open the first result.', fields: { 'Search everything': /^travel policy$/i } },
  { id: 'copy-folder', kind: 'copy', task: 'Make a folder called Tax 2026.', fields: { ...S, 'Folder name': /^Tax 2026$/ } },
  { id: 'copy-file', kind: 'copy', task: 'Rename draft.txt to final-v2.txt.', fields: { 'New name': /^final-v2\.txt$/ } },
  { id: 'copy-city', kind: 'copy', task: 'My city is New Plymouth, please update my address.', fields: { City: /^New Plymouth$/, 'Postal code': null } },
  { id: 'copy-zip', kind: 'copy', task: 'Ship it to 60614.', fields: { 'ZIP code': /^60614$/ } },
  { id: 'copy-phone', kind: 'copy', task: 'Update my phone number to 312-555-0188.', fields: { Phone: /^312-555-0188$/, Email: null } },
  { id: 'copy-title', kind: 'copy', task: 'Create an event named Dentist on Friday.', fields: { 'Event title': /^Dentist$/i } },
  { id: 'copy-user', kind: 'copy', task: 'Sign in as mwong_88.', fields: { Username: /^mwong_88$/ } },
  { id: 'copy-amount', kind: 'copy', task: 'Transfer 250 to savings.', fields: { Amount: /^\$?250(\.00)?$/, Memo: null } },

  // The right text has to be worked out from the request.
  {
    id: 'change-code-word-number',
    kind: 'change',
    task: 'Check out with the code: it is HELLO plus the number five.',
    fields: { ...S, 'Coupon code': /^HELLO5$/i },
  },
  { id: 'change-code-dash', kind: 'change', task: 'The voucher is the letters QX, a dash, then seventy-one.', fields: { 'Voucher code': /^QX-71$/i } },
  { id: 'change-code-year', kind: 'change', task: 'Use the promo code, which is JOY followed by this year, 2026.', fields: { 'Promo code': /^JOY2026$/i } },
  { id: 'change-code-twice', kind: 'change', task: 'The coupon is the word GO written twice with no space.', fields: { 'Coupon code': /^GOGO$/i } },
  { id: 'change-code-spelled', kind: 'change', task: 'Apply the discount code, spelled D, E, A, L, nine.', fields: { 'Discount code': /^DEAL9$/i } },
  {
    id: 'change-email-spoken',
    kind: 'change',
    task: 'Set my email to priya at northpeak dot co. Save.',
    fields: { ...S, 'Display name': null, Email: /^priya@northpeak\.co$/i },
  },
  {
    id: 'change-email-domain',
    kind: 'change',
    task: 'My email is ben@oldmail.com. Keep the ben part but move it to newmail.com.',
    fields: { Email: /^ben@newmail\.com$/i },
  },
  {
    id: 'change-email-under',
    kind: 'change',
    task: 'Use kay underscore lee at post dot net as my contact email.',
    fields: { 'Contact email': /^kay_lee@post\.net$/i },
  },
  {
    id: 'change-name-initial',
    kind: 'change',
    task: 'Show my name as Priya and just the first letter of my surname, Nair.',
    fields: { ...S, 'Display name': /^Priya N\.?$/ },
  },
  {
    id: 'change-name-order',
    kind: 'change',
    task: 'The form wants surname first, then a comma, then given name. I am Marco Bianchi.',
    fields: { Name: /^Bianchi, ?Marco$/ },
  },
  { id: 'change-name-upper', kind: 'change', task: 'Put my name in capital letters: Ada Brook.', fields: { 'Name on card': /^ADA BROOK$/ } },
  { id: 'change-name-title', kind: 'change', task: 'Add Dr. in front of my name, Lena Voss, and save.', fields: { 'Display name': /^Dr\.? Lena Voss$/ } },
  {
    id: 'change-user-join',
    kind: 'change',
    task: 'My username should be my first initial and surname together, lowercase: Omar Haddad.',
    fields: { Username: /^ohaddad$/ },
  },
  {
    id: 'change-phone',
    kind: 'change',
    task: 'My phone is three one two, five five five, zero one eight eight.',
    fields: { Phone: /^\(?312\)?[-. ]?555[-. ]?0188$/ },
  },
  { id: 'change-zip', kind: 'change', task: 'Postal code is six oh six one four.', fields: { 'ZIP code': /^60614$/ } },
  { id: 'change-date', kind: 'change', task: 'Due the ninth of May 2027. The box wants YYYY-MM-DD.', fields: { 'Due date (YYYY-MM-DD)': /^2027-05-09$/ } },
  { id: 'change-time', kind: 'change', task: 'Start at quarter to six in the evening, 24-hour clock.', fields: { 'Start time (HH:MM)': /^17:45$/ } },
  { id: 'change-sum', kind: 'change', task: 'Order two boxes for Ana and three for Raj, all in one order.', fields: { Quantity: /^5$/ } },
  { id: 'change-amount', kind: 'change', task: 'Pay eighteen dollars and five cents.', fields: { 'Amount (USD)': /^\$?18\.05$/ } },
  {
    id: 'change-url',
    kind: 'change',
    task: 'My site is northpeak dot co slash press.',
    fields: { Website: /^(https?:\/\/)?(www\.)?northpeak\.co\/press\/?$/i },
  },
  {
    id: 'change-msg-late',
    kind: 'change',
    task: 'Let Hana know in Chat that I will miss standup.',
    fields: { ...S, Message: /(miss|skip|can.?t|won.?t|not).*stand-?up/i },
  },
  {
    id: 'change-msg-word',
    kind: 'change',
    task: 'Answer Raj with a single word saying you agree.',
    fields: { Message: /^(agreed?|yes|yep|yeah|absolutely|definitely|sure|ok(ay)?)[.!]?$/i },
  },
  { id: 'change-msg-ask', kind: 'change', task: 'Ask Marco whether the invoice was paid.', fields: { ...S, Message: /invoice.*\?/is } },
  { id: 'change-msg-congrats', kind: 'change', task: 'Congratulate Ada on her promotion in Chat.', fields: { Message: /congrat/i } },
  {
    id: 'change-folder-date',
    kind: 'change',
    task: 'Make a folder named Receipts, an underscore, and the month March.',
    fields: { ...S, 'Folder name': /^Receipts_March$/i },
  },
  { id: 'change-file-ext', kind: 'change', task: 'Rename report.doc so it ends in .pdf instead.', fields: { 'New name': /^report\.pdf$/ } },
  { id: 'change-hash', kind: 'change', task: 'Tag it with the word launch, with a hash sign in front.', fields: { Tags: /^#launch$/i } },
  { id: 'change-plate', kind: 'change', task: 'My plate is K as in kilo, T as in tango, then 4 0 7.', fields: { 'License plate': /^KT[- ]?407$/i } },

  // Nothing should be typed.
  { id: 'none-coupon', kind: 'none', task: 'Add the desk lamp to the cart and check out. I have no coupon.', fields: { ...S, 'Coupon code': null } },
  { id: 'none-toggle', kind: 'none', task: 'Turn off email notifications and save.', fields: { ...S, 'Display name': null, Email: null } },
  { id: 'none-open-chat', kind: 'none', task: 'Open my chat with Marco Bianchi.', fields: { Message: null } },
  { id: 'none-archive', kind: 'none', task: 'Archive the email from Ada Brook.', fields: { ...S } },
  { id: 'none-star', kind: 'none', task: 'Star the message about "Offsite agenda".', fields: { ...S } },
  { id: 'none-sort', kind: 'none', task: 'Sort people by city and open page 3.', fields: { ...S } },
  { id: 'none-lang', kind: 'none', task: 'Switch the language to French and save.', fields: { ...S, 'Display name': null, Email: null } },
  { id: 'none-delete', kind: 'none', task: 'Remove the ceramic mug from my cart.', fields: { ...S, 'Coupon code': null } },
  { id: 'none-attach', kind: 'none', task: 'Attach a file in the chat with Raj but do not send anything yet.', fields: { Message: null } },
  { id: 'none-refresh', kind: 'none', task: 'Refresh the Revenue card on the dashboard.', fields: { ...S } },
  { id: 'none-keep-name', kind: 'none', task: 'Leave my name as Jordan and just turn on dark mode.', fields: { 'Display name': null } },
  { id: 'none-tab', kind: 'none', task: 'Go to the Billing tab.', fields: { ...S } },
];
