export interface DefaultTrade {
  discipline: 'civil' | 'mep';
  code: string;
  name: string;
}

export const DEFAULT_TRADES: DefaultTrade[] = [
  // Civil
  { discipline: 'civil', code: 'CON', name: 'Concrete / Structure' },
  { discipline: 'civil', code: 'BLK', name: 'Blockwork / Plaster' },
  { discipline: 'civil', code: 'PNT', name: 'Painting' },
  { discipline: 'civil', code: 'FLR', name: 'Flooring / Tiling' },
  { discipline: 'civil', code: 'CLG', name: 'Ceilings' },
  { discipline: 'civil', code: 'DOR', name: 'Doors / Ironmongery' },
  { discipline: 'civil', code: 'GLZ', name: 'Windows / Glazing' },
  { discipline: 'civil', code: 'WPF', name: 'Waterproofing / Wet Areas' },
  { discipline: 'civil', code: 'JNR', name: 'Joinery / Fit Out' },
  { discipline: 'civil', code: 'MTL', name: 'Metalwork / Railings' },
  { discipline: 'civil', code: 'EXT', name: 'External Works / Landscape' },
  { discipline: 'civil', code: 'LSF', name: 'Life Safety / Fire Stopping' },
  { discipline: 'civil', code: 'CLN', name: 'Cleaning / Protection' },
  // MEP
  { discipline: 'mep', code: 'HVC', name: 'HVAC / Ventilation' },
  { discipline: 'mep', code: 'PLB', name: 'Plumbing / Water Supply' },
  { discipline: 'mep', code: 'DRN', name: 'Drainage' },
  { discipline: 'mep', code: 'ELE', name: 'Electrical Power' },
  { discipline: 'mep', code: 'LTG', name: 'Lighting / Emergency Lighting' },
  { discipline: 'mep', code: 'FFS', name: 'Fire Fighting' },
  { discipline: 'mep', code: 'FAS', name: 'Fire Alarm' },
  { discipline: 'mep', code: 'ELV', name: 'ELV / CCTV / Access / BMS' },
  { discipline: 'mep', code: 'LFT', name: 'Lifts / Vertical Transport' },
  { discipline: 'mep', code: 'TNC', name: 'Testing & Commissioning' },
  { discipline: 'mep', code: 'LBL', name: 'Labelling / Identification' },
  { discipline: 'mep', code: 'FST', name: 'Fire Stopping / Penetrations' },
];

export const GENERATED_IMAGES = {
  concreteBefore: '/src/assets/images/snag_concrete_honeycomb_before_1794308091888.jpg',
  concreteAfter: '/src/assets/images/snag_concrete_honeycomb_after_1794308092382.jpg',
  mepBefore: '/src/assets/images/snag_mep_duct_insulation_before_1794308093550.jpg',
  mepAfter: '/src/assets/images/snag_mep_duct_insulation_after_1794308095132.jpg',
  floorPlan: '/src/assets/images/level_architectural_floorplan_1794308101017.jpg',
};
