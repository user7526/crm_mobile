// Relationship type labels/families (copied from ai_ui_react PartyRelationshipMap.js, 2026-12-30).
// [forward label (centre is the "from" side), inverse label (centre is the "to" side), family]
export const TYPE_INFO = {
  parent_of: ['Parent of', 'Child of', 'corporate'],
  brand_of: ['Brand of', 'Has brand', 'corporate'],
  division_of: ['Division of', 'Has division', 'corporate'],
  // 2026-12-31 (migration 347): HISTORICAL acquisition, from = acquired company, to = acquirer. Not current ownership/status/brand/legal identity/hierarchy/location membership.
  acquired_by: ['Acquired by', 'Acquired', 'corporate'],
  distributor_of: ['Distributor of', 'Distributed by', 'channel'],
  representative_of: ['Representative of', 'Represented by', 'channel'],
  supplier_to: ['Supplier to', 'Supplied by', 'supply'],
  customer_to: ['Customer to', 'Has customer', 'supply'],
  purchasing_for: ['Purchasing for', 'Purchasing done by', 'supply'],
  contractor_on: ['Contractor on', 'Has contractor', 'project'],
  operator_of: ['Operator of', 'Operated by', 'project'],
  developer_of: ['Developer of', 'Developed by', 'project'],
  owner_of: ['Owner of', 'Owned by', 'project'],
  engineer_on: ['Engineer on', 'Engineered by', 'project'],
  sponsor_of: ['Sponsor of', 'Sponsored by', 'project'],
  organizes: ['Organizes', 'Organized by', 'project'],
  participates_in: ['Participates in', 'Has participant', 'project'],
  competes_with: ['Competes with', 'Competes with', 'competition'],
  related_to: ['Related to', 'Related to', 'general'],
  // 2026-12-25: synthetic type for the optional "Contacts" overlay (people at the centre party, not party-to-party relationships)
  has_contact: ['Contacts', 'Contact of', 'contacts'],
};
export const FAMILY_ORDER = ['corporate', 'channel', 'supply', 'project', 'competition', 'contacts', 'general'];

export const titleCase = (s) => (s || '').replace(/_/g, ' ').replace(/^\w/, (m) => m.toUpperCase());
export const typeLabel = (type, incoming) => {
  const t = TYPE_INFO[type];
  if (!t) return titleCase(type);
  return incoming ? t[1] : t[0];
};
export const familyOf = (type) => (TYPE_INFO[type] ? TYPE_INFO[type][2] : 'general');

export const trunc = (s, n) => (s && s.length > n ? `${s.slice(0, n - 1)}\u2026` : s || '');
