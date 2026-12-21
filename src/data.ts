import type { Entity, Link, MissionEvent, Point } from './model'
import { initialTime, km, length } from './geo'
import { colors as c } from './colors'

export const mainId = 'VES-001'
export const entities: Entity[] = []
export const links: Link[] = []
export const events: MissionEvent[] = []
const add = (e: Entity) => entities.push(e)
const link = (source: string, target: string, label: string) => links.push({ source, target, label })
const num = (n: number) => String(n).padStart(3, '0')
function event(
  entityId: string,
  at: number,
  title: string,
  detail: string,
  severity: MissionEvent['severity'] = 'info',
) {
  events.push({ id: 'EVT-' + num(events.length + 1), entityId, at, title, detail, severity })
}
const orgs = [
  ['Asteria Maritime Authority', 'Government agency', 'Coastal operations and vessel reporting'],
  ['Solstice Marine', 'Container operator', 'Scheduled container services through the Asterian Strait'],
  ['Asteria Coast Guard', 'Rescue service', 'Coordinates the surface response and rescue flights'],
  ['Orin Ferry Lines', 'Ferry operator', 'Passenger links between the outer islands'],
  ['Arden Logistics', 'Freight operator', 'Dry cargo and industrial freight'],
  ['Kestrel Aviation', 'Regional airline', 'Scheduled passenger flights and charter aircraft'],
  ['Hydrographic Office', 'Survey agency', 'Maintains marine charts and hazard notices'],
  ['Westhaven Port Trust', 'Port authority', 'Harbor services and berth allocations'],
  ['Pelagic Shipping', 'Tanker operator', 'Coastal liquid cargo carriers'],
  ['Asteria Weather Service', 'Weather service', 'Issues marine forecasts and visibility advisories'],
]
orgs.forEach(([name, subtitle, description], i) =>
  add({
    id: 'ORG-' + num(i + 1),
    name,
    subtitle,
    description,
    kind: 'organization',
    color: c.org,
    status: 'Active',
    properties: { Jurisdiction: 'Republic of Asteria', Registry: 'AST-GOV-' + (8140 + i) },
  }),
)

const ports: [string, Point, string, string][] = [
  ['Port Azure', [769, 862], 'Container terminal', 'AZR'],
  ['Port Selene', [1515, 944], 'Deepwater port', 'SEL'],
  ['Northhaven', [1034, 707], 'Regional harbor', 'NHV'],
  ['Orin Island', [1157, 1142], 'Ferry terminal', 'ORN'],
  ['Port Vela', [1451, 746], 'Sheltered harbor', 'VEL'],
  ['San Aurelio', [1957, 602], 'Freight terminal', 'AUR'],
  ['Westhaven', [622, 1234], 'Cargo terminal', 'WHV'],
  ['Serrin Quay', [1748, 855], 'Industrial pier', 'SRQ'],
  ['Cape Arlo', [1113, 632], 'Fishing harbor', 'CRL'],
]
ports.forEach(([name, point, subtitle, code], i) => {
  const id = 'PRT-' + num(i + 1)
  add({
    id,
    name,
    point,
    subtitle,
    kind: 'port',
    color: c.port,
    photo: 'port',
    layer: 'ports',
    status: 'Open',
    priority: i <= 2 ? 2 : 0,
    properties: {
      'Port code': 'AS ' + code,
      Berths: String([12, 16, 4, 3, 5, 7, 9, 4, 2][i]),
      Pilotage: i % 2 ? 'By request' : 'Required',
      Authority: orgs[i % 2 ? 0 : 7][0],
    },
  })
  link(id, i % 2 ? 'ORG-001' : 'ORG-008', 'Managed by')
})
const stations: [string, Point, number, number][] = [
  ['Cape Arlo', [969, 696], 234, 142],
  ['Selene Ridge', [1378, 1056], 225, 318],
  ['West Beacon', [690, 1110], 190, 69],
  ['Vela Point', [1563, 685], 180, 225],
  ['North Sound', [1845, 742], 229, 288],
  ['Orin Light', [1118, 1181], 179, 311],
  ['Outer Head', [471, 1436], 183, 31],
]
stations.forEach(([name, point, radius, course], i) => {
  const id = 'STN-' + num(i + 1)
  add({
    id,
    name: name + ' Station',
    label: 'CS-' + String(i + 1).padStart(2, '0'),
    subtitle: 'Coastal monitoring station',
    kind: 'station',
    layer: 'stations',
    color: c.sensor,
    point,
    radius,
    course,
    status: 'Online',
    properties: {
      Network: 'CoastNet',
      Coverage: (radius * km).toFixed(1) + ' km',
      Sector: course + '°',
      Source: 'Surface radar',
      'Station ID': 'CS-' + num(i + 1),
    },
  })
  link(id, 'ORG-001', 'Operated by')
})
const zones: Entity[] = [
  {
    id: 'ZON-001',
    name: 'Exclusion Zone 01',
    label: 'ZONE 01',
    point: [1326, 699],
    polygon: [
      [1223, 653],
      [1329, 594],
      [1453, 640],
      [1440, 728],
      [1355, 783],
      [1238, 749],
    ],
    subtitle: 'Temporary closure',
    color: c.hazard,
    kind: 'zone',
    status: 'Restricted',
    description:
      'Floating debris has been reported north of the transit lane. The harbor office closed this area pending a survey.',
    properties: { Notice: 'MA-118', Effective: '08:00 UTC', Review: '14:00 UTC' },
  },
  {
    id: 'ZON-002',
    name: 'Search Area Bravo',
    label: 'BRAVO',
    point: [941, 1057],
    radius: 98,
    subtitle: 'Maritime search area',
    color: c.warning,
    kind: 'zone',
    status: 'In progress',
    description: 'Surface teams are recovering a lost instrument buoy west of Orin Island.',
    properties: { Radius: '15.7 km', Coordinator: 'Asteria Coast Guard' },
  },
  {
    id: 'ZON-003',
    name: 'East Anchorage',
    label: 'ANCHORAGE E',
    point: [1727, 665],
    polygon: [
      [1668, 580],
      [1788, 594],
      [1813, 704],
      [1691, 748],
      [1645, 704],
    ],
    subtitle: 'Designated anchorage',
    color: c.rescue,
    kind: 'zone',
    status: 'Open',
    properties: { Berths: '8', Authority: 'Asteria Maritime Authority' },
  },
  {
    id: 'ZON-004',
    name: 'West Channel',
    label: 'WEST CHANNEL',
    point: [684, 1350],
    polygon: [
      [588, 1288],
      [758, 1281],
      [806, 1374],
      [692, 1428],
      [577, 1398],
    ],
    subtitle: 'Weather advisory',
    color: c.warning,
    kind: 'zone',
    status: 'Caution',
    properties: { Visibility: '2.4 km', Source: 'Weather Service' },
  },
]
zones.forEach((z, i) => {
  add({ ...z, layer: 'zones' })
  link(z.id, ['ORG-007', 'ORG-003', 'ORG-001', 'ORG-010'][i], 'Maintained by')
})

// Every moving object follows a time-calibrated polyline through the exercise area.
// The middle point is its exact position at the start of the simulated live view.
function route(past: Point[], point: Point, planned: Point[], speed: number) {
  const unit = (km * 3600) / (speed * 1.852)
  return {
    point,
    speed,
    track: [...past, point, ...planned],
    start: initialTime - length([...past, point]) * unit,
    end: initialTime + length([point, ...planned]) * unit,
  }
}

type Ship = [name: string, type: number, point: Point, from: Point[], to: Point[], speed: number, port: number]
const traffic: Ship[] = [
  [
    'MV Meridian',
    0,
    [1138, 884],
    [
      [530, 1421],
      [714, 1360],
      [845, 1252],
      [906, 1154],
      [979, 1051],
      [1009, 964],
      [1087, 905.737704918],
    ],
    [
      [1260, 832],
      [1406, 861],
      [1486, 926],
    ],
    14.2,
    2,
  ],
  [
    'Orion Dawn',
    1,
    [1292, 902],
    [
      [1730, 784],
      [1530, 873],
    ],
    [
      [1100, 971],
      [1002, 1152],
      [904, 1287],
    ],
    10.4,
    7,
  ],
  [
    'MV Alcyon',
    1,
    [992, 798],
    [
      [1448, 851],
      [1281, 787],
      [1142, 784],
    ],
    [
      [879, 827],
      [782, 847],
    ],
    11.6,
    1,
  ],
  [
    'Sierra Star',
    2,
    [1442, 847],
    [
      [1145, 763],
      [1256, 805],
    ],
    [
      [1596, 813],
      [1701, 700],
    ],
    12.4,
    6,
  ],
  [
    'Aster Link',
    3,
    [1074, 1083],
    [[1141, 1123]],
    [
      [936, 963],
      [802, 874],
    ],
    18.7,
    1,
  ],
  [
    'Northwind',
    2,
    [875, 898],
    [[811, 869]],
    [
      [988, 884],
      [1140, 817],
      [1396, 833],
      [1544, 893],
    ],
    9.8,
    2,
  ],
  [
    'MV Cormorant',
    1,
    [1186, 993],
    [
      [806, 865],
      [976, 935],
    ],
    [
      [1246, 1026],
      [1345, 1027],
    ],
    8.6,
    2,
  ],
  [
    'Vega II',
    3,
    [1209, 739],
    [[1094, 699]],
    [
      [1376, 808],
      [1428, 785],
    ],
    16.7,
    5,
  ],
  [
    'Ionia',
    1,
    [1364, 816],
    [[1538, 833]],
    [
      [1240, 803],
      [1116, 829],
      [941, 865],
      [789, 850],
    ],
    12.2,
    1,
  ],
  [
    'Mistral Bay',
    2,
    [966, 1190],
    [
      [1260, 1034],
      [1095, 1064],
    ],
    [
      [822, 1325],
      [673, 1381],
    ],
    8.5,
    7,
  ],
  [
    'Aquila',
    1,
    [822, 822],
    [[787, 851]],
    [
      [931, 810],
      [1063, 837],
      [1197, 916],
    ],
    10.2,
    8,
  ],
  [
    'Halcyon Sea',
    2,
    [1523, 881],
    [
      [1820, 745],
      [1724, 806],
    ],
    [
      [1319, 915],
      [1116, 980],
    ],
    11.5,
    4,
  ],
  [
    'MV Ulysses',
    1,
    [1627, 764],
    [
      [1943, 373],
      [1818, 558],
    ],
    [
      [1526, 826],
      [1386, 868],
      [1101, 877],
    ],
    13.1,
    1,
  ],
  [
    'Blue Quay',
    1,
    [1016, 1027],
    [[1002, 1220]],
    [
      [1020, 975],
      [1082, 837],
      [1084, 706],
    ],
    7.3,
    3,
  ],
  [
    'Azure Spirit',
    3,
    [1119, 804],
    [[1067, 722]],
    [
      [1170, 914],
      [1187, 1103],
    ],
    17.3,
    4,
  ],
  [
    'San Telmo',
    1,
    [850, 1102],
    [[815, 944]],
    [
      [864, 1234],
      [910, 1305],
    ],
    8.8,
    7,
  ],
  [
    'Silver Crest',
    1,
    [1255, 1075],
    [
      [1026, 939],
      [1165, 1014],
    ],
    [[1232, 1096]],
    6.4,
    4,
  ],
  [
    'Caspian Jet',
    3,
    [1589, 832],
    [[1687, 780]],
    [
      [1447, 864],
      [1274, 958],
      [1189, 1098],
    ],
    15.4,
    4,
  ],
  [
    'Olympia',
    2,
    [1772, 535],
    [[1946, 192]],
    [
      [1650, 639],
      [1616, 736],
      [1674, 807],
    ],
    14.7,
    8,
  ],
  [
    'Nereid',
    3,
    [1336, 442],
    [[1313, 600]],
    [
      [1433, 408],
      [1532, 311],
      [1645, 245],
    ],
    17.6,
    6,
  ],
  [
    'Solace',
    1,
    [1768, 755],
    [
      [1714, 612],
      [1705, 722],
    ],
    [
      [1646, 814],
      [1525, 842],
    ],
    8.7,
    5,
  ],
  [
    'MV Tern',
    1,
    [702, 1334],
    [[491, 1441]],
    [
      [893, 1295],
      [1004, 1197],
    ],
    10.9,
    4,
  ],
  [
    'Ardent Sky',
    2,
    [583, 1302],
    [[651, 1285]],
    [
      [419, 1398],
      [388, 1499],
    ],
    9.2,
    7,
  ],
  ['Mercury', 1, [1558, 561], [[1720, 346]], [[1538, 601]], 6.6, 5],
  [
    'Endeavour',
    1,
    [1826, 326],
    [[1664, 454]],
    [
      [1958, 200],
      [2050, 130],
    ],
    12.7,
    6,
  ],
  [
    'Sable Queen',
    3,
    [1044, 1160],
    [
      [1134, 855],
      [1056, 1053],
    ],
    [
      [975, 1280],
      [826, 1334],
    ],
    18.1,
    7,
  ],
  ['Adria Mar', 1, [1631, 467], [[1745, 561]], [[1837, 320]], 10.8, 6],
  [
    'MV Libra',
    2,
    [728, 1406],
    [[944, 1324]],
    [
      [590, 1402],
      [425, 1445],
    ],
    8.3,
    7,
  ],
  [
    'Rescue 12',
    4,
    [1244, 795],
    [
      [1423, 916],
      [1364, 852],
    ],
    [
      [1199, 721],
      [1128, 703],
    ],
    11.3,
    3,
  ],
  [
    'Rescue 07',
    4,
    [893, 1010],
    [[842, 923]],
    [
      [976, 1104],
      [1046, 1097],
    ],
    9.4,
    4,
  ],
  [
    'Rescue 21',
    4,
    [1381, 972],
    [[1159, 1097]],
    [
      [1424, 902],
      [1348, 824],
    ],
    8.1,
    2,
  ],
  [
    'Tender 04',
    4,
    [906, 846],
    [[810, 868]],
    [
      [985, 816],
      [1053, 729],
    ],
    7.8,
    3,
  ],
  [
    'Rescue 19',
    4,
    [1590, 587],
    [[1789, 400]],
    [
      [1678, 696],
      [1664, 805],
    ],
    14.6,
    8,
  ],
]
const shipTypes = ['Container ship', 'Bulk carrier', 'Product tanker', 'Passenger ferry', 'Rescue vessel']
const photos = ['meridian', 'bulk', 'tanker', 'ferry', 'rescue']
traffic.forEach(([name, type, point, from, to, speed, port], i) => {
  const id = 'VES-' + num(i + 1),
    operator = [2, 5, 9, 4, 3][type]
  const flag = type > 2 || i === 0 ? 'Asteria' : ['Veyra', 'Caldera', 'Asteria', 'Lyris'][i % 4]
  add({
    id,
    name,
    kind: 'vessel',
    subtitle: shipTypes[type],
    ...route(from, point, to, speed),
    layer: type === 4 ? 'response' : 'vessels',
    color: type === 4 ? c.rescue : c.vessel,
    status: 'Underway',
    photo: photos[type],
    priority: i === 0 ? 5 : [1, 3, 5, 9, 28, 29].includes(i) ? 2 : 0,
    properties: {
      MMSI: String(901284500 + i * 103 + 17),
      'Call sign': (type === 4 ? 'ACG' : 'AS') + (312 + i * 35) + 'K',
      Flag: flag,
      Destination: ports[port - 1][0],
      Operator: orgs[operator - 1][0],
      Length: [294, 182, 209, 76, 24][type] + (type ? i % 11 : 0) + ' m',
      Beam: [32, 30, 36, 19, 8][type] + ' m',
      Source: type === 4 ? 'Coast Guard' : 'AIS network',
    },
  })
  link(id, 'ORG-' + num(operator), 'Operated by')
  link(id, 'PRT-' + num(port), 'Destination')
  if (i < 4) link(id, 'PRT-' + num([7, 6, 5, 3][i]), 'Departed')
})
const flights: [string, Point, number, number][] = [
  ['KESTREL 02', [1102, 642], 115, 116],
  ['AST 408', [1497, 1081], 287, 192],
  ['AST 233', [794, 693], 52, 207],
  ['KESTREL 05', [1326, 1196], 329, 133],
  ['ORX 102', [1664, 472], 172, 176],
  ['AST 554', [621, 1176], 8, 213],
  ['ORX 306', [1869, 951], 238, 196],
]
flights.forEach(([name, point, angle, speed], i) => {
  const id = 'AIR-' + num(i + 1),
    patrol = name.startsWith('KESTREL')
  const theta = (angle * Math.PI) / 180
  const offset = (d: number, shift = 0): Point => [
    point[0] + d * Math.sin(theta) + shift * Math.cos(theta),
    point[1] - d * Math.cos(theta) + shift * Math.sin(theta),
  ]
  const path = patrol
    ? [offset(-310, 132), offset(-372, 71), offset(-322, 0), offset(-62)]
    : [offset(i === 4 || i === 6 ? -400 : -520)]
  const next = patrol ? [offset(216), offset(275, 65), offset(224, 132), offset(-310, 132)] : [offset(588)]
  const current = route(path, point, next, speed)
  // Patrol aircraft fly a closed survey circuit. Scheduled flights pass through once.
  if (patrol) {
    const circuit = current.track.slice(1),
      ms = current.end - current.start
    current.track = [current.track[0], ...Array.from({ length: 16 }, () => circuit).flat()]
    current.start -= ms * 11
    current.end += ms * 4
  }
  add({
    id,
    name,
    kind: 'aircraft',
    ...current,
    subtitle: patrol ? 'Search aircraft' : 'Regional turboprop',
    color: c.air,
    photo: 'plane',
    status: 'Airborne',
    layer: 'aircraft',
    priority: i < 3 ? 2 : 0,
    properties: {
      'Call sign': name,
      Altitude: [3200, 12500, 7600, 4300, 18900, 20600, 17000][i].toLocaleString('en-US') + ' ft',
      Operator: orgs[patrol ? 2 : 5][0],
      Source: 'ADS-B receiver',
    },
  })
  link(id, patrol ? 'ORG-003' : 'ORG-006', 'Operated by')
  if (patrol) link(id, i ? 'ZON-002' : 'ZON-001', 'Observing')
})
const reports: [string, Point, string, string, string, number, MissionEvent['severity']][] = [
  [
    'Floating debris',
    [1328, 691],
    'North channel',
    'ZON-001',
    'Two shipping pallets and a section of buoy line were observed in the closed channel. A survey is in progress.',
    16711,
    'critical',
  ],
  [
    'Buoy signal lost',
    [956, 1072],
    'Orin approach',
    'ZON-002',
    'Instrument buoy B-42 stopped reporting its position. Recovery crews are searching the last confirmed area.',
    16242,
    'warning',
  ],
  [
    'Reduced visibility',
    [1745, 537],
    'Eastern approach',
    'STN-005',
    'An incoming fog bank reduced visibility to 1.8 nautical miles. The next observation is due in thirty minutes.',
    15722,
    'warning',
  ],
  [
    'Track correlation',
    [1087, 918],
    'Central transit lane',
    'VES-001',
    'The identity of MV Meridian was verified against a bridge report and the regional vessel registry.',
    15541,
    'success',
  ],
  [
    'Fairway inspection',
    [1536, 890],
    'Selene harbor',
    'PRT-002',
    'The pilot station confirmed that the inbound fairway is open to deep-draft vessels.',
    14390,
    'info',
  ],
  [
    'Ferry service resumed',
    [730, 1327],
    'West channel',
    'VES-022',
    'Scheduled passenger traffic has resumed following a wind hold in the western channel.',
    12680,
    'success',
  ],
  [
    'Marker displaced',
    [1827, 748],
    'East anchorage',
    'PRT-008',
    'The harbor service recorded a temporary position for the outer entrance buoy.',
    9960,
    'warning',
  ],
  [
    'Weather update',
    [674, 1375],
    'West channel',
    'ZON-004',
    'Southwest winds have decreased. Reduced visibility remains possible near the coast.',
    8420,
    'info',
  ],
  [
    'Transit clearance',
    [845, 1252],
    'Westhaven approach',
    'VES-001',
    'The harbor master approved the scheduled eastbound passage of MV Meridian.',
    6720,
    'info',
  ],
  [
    'Morning survey',
    [1268, 641],
    'Cape Arlo',
    'ZON-001',
    'A drifting obstruction was reported during the opening survey of the north channel.',
    0,
    'critical',
  ],
]
reports.forEach(([name, point, area, target, detail, at, severity], i) => {
  const id = 'REP-' + num(i + 1)
  add({
    id,
    name,
    kind: 'report',
    point,
    subtitle: area,
    layer: 'reports',
    color: severity === 'critical' ? c.hazard : severity === 'warning' ? c.warning : c.place,
    description: detail,
    priority: i < 2 ? 2 : 0,
    status: i < 3 ? 'Open' : 'Reviewed',
    properties: {
      'Report ID': 'MA-' + (118 - i),
      'Logged by': orgs[[6, 2, 9, 0, 7, 3, 7, 9, 0, 6][i]][0],
      Location: area,
      Classification: 'Exercise',
    },
  })
  link(id, target, 'Concerns')
  link(id, 'ORG-' + num([7, 3, 10, 1, 8, 4, 8, 10, 1, 7][i]), 'Filed by')
  event(id, at, name, detail, severity)
})
link('VES-001', 'STN-001', 'Observed by')
link('VES-029', 'ZON-001', 'Assigned to')
link('VES-030', 'ZON-002', 'Assigned to')
link('VES-031', 'ZON-002', 'Assigned to')
link('VES-029', 'AIR-001', 'Coordinating with')
link('VES-030', 'AIR-004', 'Coordinating with')
link('REP-001', 'AIR-001', 'Reported by')
link('REP-004', 'STN-002', 'Confirmed by')
link('PRT-002', 'STN-002', 'Served by')
link('PRT-001', 'STN-003', 'Served by')
link('PRT-003', 'STN-001', 'Served by')
link('PRT-004', 'STN-006', 'Served by')
link('ORG-002', 'ORG-008', 'Berthing agreement')
link('ORG-006', 'ORG-001', 'Flight data partner')
event(
  'VES-001',
  1200,
  'Underway from Westhaven',
  'The cargo manifest was cleared for the crossing to Port Selene.',
  'success',
)
event(
  'VES-001',
  9840,
  'Channel entry',
  'Vessel entered the central strait. Coastal stations are receiving a continuous AIS signal.',
)
event(
  'VES-001',
  14814,
  'Course updated',
  'The bridge confirmed the eastbound route south of Exclusion Zone 01.',
)
event(
  'VES-001',
  16861,
  'Position confirmed',
  'Cape Arlo Station matched the latest AIS position to MV Meridian.',
  'success',
)
event(
  'VES-030',
  16460,
  'Rescue 07 on station',
  'Surface crew started a visual search for the missing instrument buoy.',
)
event(
  'VES-029',
  16109,
  'North channel survey',
  'Rescue 12 is coordinating with KESTREL 02 along the south edge of the closure.',
)
event(
  'ZON-002',
  16004,
  'Search area defined',
  'The Coast Guard published the southwest search boundary.',
  'warning',
)
event(
  'ZON-001',
  11069,
  'Closure extended',
  'The temporary restriction stays in effect until the next inspection.',
  'critical',
)
event(
  'AIR-001',
  16794,
  'Survey pass complete',
  'The crew transmitted a new observation to the Hydrographic Office.',
  'success',
)
event('PRT-002', 15414, 'Berth reserved', 'Berth 4 is available for the inbound container service.')
event(
  'STN-002',
  13905,
  'Sensor check complete',
  'All coastal radio channels passed the scheduled check.',
  'success',
)
event(
  'AIR-004',
  13211,
  'Survey sector updated',
  'The relief aircraft received the western shoreline observation plan.',
)
for (let i = 0; i < 28; i++) {
  const ship = entities.find((e) => e.id === 'VES-' + num(i + 1))!
  const t = 335 + ((i * 2681 + 421) % 14320)
  event(
    ship.id,
    t,
    ship.name + ' · registry check',
    'The coastal registry matched ' + ship.name + ' to ' + ship.properties!.Operator + '.',
    i % 4 === 0 ? 'success' : 'info',
  )
  if (i % 2 === 1)
    event(
      ship.id,
      t + 1262,
      'Port call logged',
      'The operator confirmed the next call at ' + ship.properties!.Destination + '.',
    )
}
stations.forEach(([name], i) =>
  event(
    'STN-' + num(i + 1),
    1232 + i * 1904,
    name + ' connected',
    'CoastNet received the scheduled station health report.',
    'success',
  ),
)
event(
  'VES-001',
  initialTime + 14,
  'Optical pass',
  'Skylark 04 recorded the eastbound crossing. Orbital coverage overlaps the observation.',
  'success',
)
event(
  'VES-029',
  17330,
  'Surface report received',
  'The rescue crew checked the northern boundary of the temporary restriction.',
)
event(
  'AIR-001',
  17685,
  'Survey route updated',
  'KESTREL 02 relayed an updated wind observation to the search team.',
)
event('STN-003', 18130, 'Station handover', 'The adjacent service sector accepted the next reporting period.')
event('VES-030', 18518, 'Recovery crew update', 'The buoy crew sent a situation report to Orin Island.')
event(
  'VES-002',
  18881,
  'Transit confirmed',
  'The registry reconciled the last three service messages.',
  'success',
)
event('PRT-002', 19244, 'Pilot roster updated', 'Harbor staff confirmed one afternoon pilot is available.')
event(
  'ZON-001',
  19650,
  'Closure review due',
  'Inspectors requested another surface survey before reopening the area.',
  'warning',
)
event('VES-001', 19815, 'Traffic advisory received', 'The bridge acknowledged the temporary traffic advisory.')
event(
  'VES-031',
  20104,
  'Relief crew checked in',
  'Rescue 21 confirmed communications with the joint exercise staff.',
  'success',
)
event('STN-004', 20753, 'Radio watch transferred', 'The afternoon operator accepted the watch log.')
event(
  'PRT-002',
  21166,
  'Berth inspection complete',
  'The port team cleared the cargo berth for service.',
  'success',
)
event('ORG-001', 21548, 'Handover prepared', 'The civil maritime authority compiled the next-shift log.')
events.sort((a, b) => b.at - a.at)
export const byId = new Map(entities.map((e) => [e.id, e]))
export function related(id: string, connections = links) {
  return connections
    .filter((l) => l.source === id || l.target === id)
    .map((l) => ({
      entity: byId.get(l.source === id ? l.target : l.source)!,
      label: l.label,
      inbound: l.target === id,
      link: l,
    }))
}
export function searchEntities(q: string, rows: Entity[] = entities) {
  const words = q.trim().toLowerCase().split(/\s+/)
  return rows
    .filter((e) => {
      const index = [
        e.id,
        e.name,
        e.subtitle,
        e.kind,
        e.status,
        e.description,
        ...Object.values(e.properties || {}),
      ]
        .join(' ')
        .toLowerCase()
      return words.every((word) => index.includes(word))
    })
    .sort(
      (a, b) =>
        Number(b.name.toLowerCase().startsWith(words[0])) - Number(a.name.toLowerCase().startsWith(words[0])),
    )
}
export const locations: [string, number, number, 'region' | 'sea' | 'city' | 'town'][] = [
  ['ASTERIA', 872, 435, 'region'],
  ['VELA', 1530, 700, 'region'],
  ['LYRIS', 1580, 1238, 'region'],
  ['Asterian Strait', 1133, 980, 'sea'],
  ['Vela Sound', 1630, 621, 'sea'],
  ['West Channel', 547, 1370, 'sea'],
  ['Cape Arlo', 1091, 595, 'town'],
  ['Westhaven', 593, 1165, 'city'],
  ['Aurelio', 2043, 650, 'city'],
  ['Riven Bay', 664, 699, 'town'],
  ['Tarsis', 979, 538, 'town'],
  ['Northwell', 874, 582, 'town'],
  ['Serrin', 1809, 891, 'city'],
  ['Veyra', 1400, 377, 'town'],
  ['Mirador', 1409, 1126, 'town'],
  ['Kalos', 1630, 1059, 'town'],
  ['Astor', 622, 925, 'city'],
  ['Easton', 711, 1057, 'town'],
  ['Adria', 1450, 1356, 'town'],
  ['West Cape', 483, 1222, 'town'],
  ['Alcion', 1070, 350, 'town'],
  ['Corvus', 1226, 504, 'town'],
  ['Terral', 840, 742, 'town'],
  ['Luna', 860, 328, 'town'],
  ['Alder', 1775, 1146, 'town'],
  ['Monast', 518, 734, 'town'],
]
