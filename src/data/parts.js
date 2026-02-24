export const PART_CATEGORIES = [
  {
    label: 'Engine',
    icon: '🔧',
    parts: [
      'Engine Mounting FR',
      'Engine Mounting RR',
      'Engine Mounting RH',
      'Engine Mounting LH',
      'Igition Coil',
      'ISC',
      'PCV',
      'Seal Crankshaft Belakang',
      'Sensor MAF',
      'Sensor CKP',
      'Sensor CMP',
      'Sensor IAT',
      'Sensor O2',
      'Temp. Switch',
      'Tensioner',
      'Throttle Assy',
      'V-Belt',
    ],
  },
  {
    label: 'Cooling System',
    icon: '🌡️',
    parts: ['Tutup Radiator', 'Radiator', 'Motor Fan Radiator'],
  },
  {
    label: 'Fuel System',
    icon: '⛽',
    parts: ['Fuel Filter', 'Fuel Pump', 'Injektor'],
  },
  {
    label: 'Electrical System',
    icon: '⚡',
    parts: ['Motor Starter', 'Magnetic S/W', 'Alternator'],
  },
  {
    label: 'Brake System',
    icon: '🛑',
    parts: ['Master Rem', 'Wheel Cylinder Rem', 'Piston Caliper', 'Rack Steer'],
  },
  {
    label: 'UnderStel',
    icon: '🔩',
    parts: [
      'Upper Arm',
      'Boot Shock Absorber',
      'Bounding Shock Absorber',
      'Boot Steer',
      'Karet Stabilizer',
      'Seal Drive Shaft',
      'Boot Drive Shaft',
      'Drive Shaft LH',
      'Drive Shaft RH',
      'Bearing Roda Depan',
      'Bearing Roda Belakang',
    ],
  },
  {
    label: 'Drive Train',
    icon: '⚙️',
    parts: [
      'Filter CVT',
      'Kopling Set',
      'Seal Input Shaft',
      'Seal Output Shaft',
      'Mounting Transmisi',
      'Master Kopling',
    ],
  },
];

export const ALL_PARTS = PART_CATEGORIES.flatMap((c) => c.parts);

