// An address returned with a specific search result belongs to that selection only.
// Never infer it from a project name, a parcel, coordinates or a previous visit.
const locations = new WeakMap();
const simplified = (s) =>
  typeof s === 'string' && !/[\p{Cc}\p{Cf}]/u.test(s) ? s.normalize('NFC').trim() : '';

export function addressHint(name) {
  const match = simplified(name).match(
    /^([\p{L}\d][\p{L}\p{M}\d .’'\-/]{1,77} \d{1,5} ?[a-z]?) *, *(\d{5}) +([\p{L}][\p{L}\p{M}\- .'’()/]{1,54})$/iu,
  );
  return match && match[2] !== '00000' ? { street: match[1], postcode: match[2], city: match[3] } : {};
}

export function addressFromResult(p) {
  if (!p || (p.countrycode && simplified(p.countrycode).toUpperCase() !== 'DE')) return null;
  const street = simplified(p.street),
    number = simplified(p.housenumber);
  const city = simplified(p.city || p.town || p.village),
    postcode = simplified(p.postcode);
  if (
    !/\p{L}/u.test(street) ||
    !/^[1-9]\d{0,4} ?[a-z]?$/i.test(number) ||
    !/^\d{5}$/.test(postcode) ||
    !city
  )
    return null;
  const value = addressHint(street + ' ' + number + ', ' + postcode + ' ' + city);
  return value.street === street + ' ' + number && value.postcode === postcode && value.city === city
    ? Object.freeze(value)
    : null;
}

export function keepLocationAddress(site, address) {
  locations.delete(site);
  if (
    !address ||
    !site ||
    site.polygon ||
    site.parcel ||
    !Number.isFinite(site.lat) ||
    !Number.isFinite(site.lon)
  )
    return;
  const { street, postcode, city } = address;
  if (!street || !postcode || !city) return;
  const valid = addressHint(street + ', ' + postcode + ' ' + city);
  if (valid.street !== street || valid.postcode !== postcode || valid.city !== city) return;
  locations.set(site, { lat: site.lat, lon: site.lon, name: site.name, value: Object.freeze(valid) });
}

export function locationAddress(site) {
  const saved = locations.get(site);
  return saved &&
    !site.parcel &&
    !site.polygon &&
    saved.lat === site.lat &&
    saved.lon === site.lon &&
    saved.name === site.name
    ? saved.value
    : null;
}
