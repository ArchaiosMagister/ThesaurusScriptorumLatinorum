// Display only. Resolve search offsets, clipping and editorial marks on the source first.
const forms = { ae: 'æ', Ae: 'Æ', AE: 'Æ', oe: 'œ', Oe: 'Œ', OE: 'Œ' };
export function latinPreview(text) {
  return text.replace(/ae|Ae|AE|oe|Oe|OE/gu, pair => forms[pair]);
}
