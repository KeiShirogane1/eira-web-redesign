export type ProgramTab = 'certifications' | 'training' | 'review' | 'competitions';

export interface ProgramItem {
  id: string;
  tab: ProgramTab;
  title: string;
  category: string;
  price: string;
  originalPrice?: string;
  isFree?: boolean;
  questions: number;
  durationMinutes: number;
  level: string;
  description: string;
  outcomes: string[];
  thumbnail: string;
  accentColor: string;
}

export interface Accreditation {
  id: string;
  issuer: string;
  title: string;
  detail: string;
  code?: string;
}

export interface PartnerItem {
  name: string;
  group: 'schools' | 'industry' | 'sponsors';
  location?: string;
  logo?: string;
}

export interface CategoryField {
  id: string;
  name: string;
  programCount: number | null;
  comingSoon?: boolean;
  description: string;
  image: string;
  targetTab: ProgramTab;
  filterQuery: string;
}

export interface EcosystemNode {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  url?: string;
  targetTab?: ProgramTab;
  logo?: string;
}

export interface Testimonial {
  id: string;
  quote: string;
  author: string;
  role: string;
  institution: string;
  initials: string;
  track: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export type LegalDocKey = 'privacy' | 'terms' | 'cookies';

export interface LegalDoc {
  title: string;
  updated: string;
  sections: { heading: string; body: string }[];
}

export const HERO_METRICS = [
  { value: '56,000+', label: 'Learners enrolled' },
  { value: '170+', label: 'Expert instructors' },
  { value: '25+', label: 'Years of experience' },
];

export const HERO_PHOTOS = [
  {
    src: 'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
    alt: 'Humanoid robotics demonstration at EIRA',
    caption: 'Humanoid & Sumo Robotics',
  },
  {
    src: 'https://eira.erovoutika.ph/hero/competition-track.jpg',
    alt: 'Line-following robotics competition track',
    caption: 'Autonomous Track Arena',
  },
  {
    src: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    alt: 'Hands-on microcontroller and electronics assembly',
    caption: 'Embedded Electronics Lab',
  },
  {
    src: 'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
    alt: 'Students testing autonomous sumo robots',
    caption: 'Hands-on Hardware Build',
  },
];

export const ACCREDITATIONS: Accreditation[] = [
  {
    id: 'comptia',
    issuer: 'CompTIA',
    title: 'Authorized Training Partner',
    detail: 'Official delivery partner for industry-recognized IT & emerging tech tracks.',
  },
  {
    id: 'prc',
    issuer: 'PRC Philippines',
    title: 'Accredited CPD Provider',
    detail: 'Recognized continuing professional development provider for licensed engineers.',
    code: 'ECE-2022-014',
  },
  {
    id: 'pesms',
    issuer: 'PESMS',
    title: 'Best Choice Awardee',
    detail: 'Recognized for excellence in engineering and robotics education.',
    code: '2020–2021',
  },
  {
    id: 'automation',
    issuer: 'Industry Recognition',
    title: 'Best Automation & Robotics Provider',
    detail: 'Awarded for practical, lab-backed automation and mechatronics training.',
  },
  {
    id: 'psma',
    issuer: 'Phil. Social Media Awards',
    title: 'Electronics & Robotics Star Brand',
    detail: 'Honored for national community impact in STEM & robotics.',
    code: '2020',
  },
];

export const PARTNERS: PartnerItem[] = [
  // Schools (39)
  {
    name: 'Adamson University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/ADAMSON%20UNIVERSITY.png',
  },
  {
    name: 'AMA College Binan',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/ama-college-Binan.png',
  },
  {
    name: 'Ateneo de Zamboanga University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/ATENEO%20DE%20ZAMBOANGA%20UNIVERSITY.png',
  },
  {
    name: 'Batangas State University - Alangilan Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/BATANGAS%20STATE%20UNIVERSITY%20-%20ALANGILAN%20CAMPUS.jpg',
  },
  {
    name: 'Batangas State University JPLPC Malvar',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/BATANGAS%20STATE%20UNIVERSITY%20JPLPC%20MALVAR.jpg',
  },
  {
    name: 'Bicol University Polangui Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/BICOL%20UNIVERSITY%20POLANGUI%20CAMPUS.png',
  },
  {
    name: 'Bulacan State University - Main Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/BULACAN%20STATE%20UNIVERSITY%20-%20MAIN%20CAMPUS.jpg',
  },
  {
    name: 'Bulacan State University - Sarmiento Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/BULACAN%20STATE%20UNIVERSITY%20-%20SARMIENTO%20CAMPUS.png',
  },
  {
    name: 'Cagayan State University - Carig Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/CAGAYAN%20STATE%20UNIVERSITY%20-%20CARIG%20CAMPUS.png',
  },
  {
    name: 'Cavite State University - Bacoor Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/CAVITE%20STATE%20UNIVERSITY%20-%20BACOOR%20CAMPUS.jpeg',
  },
  {
    name: 'Cavite State University - Indang Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/CAVITE%20STATE%20UNIVERSITY%20-%20INDANG%20CAMPUS.png',
  },
  {
    name: 'Centro Escolar University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/CENTRO%20ESCOLAR%20UNIVERSITY.png',
  },
  {
    name: 'Colegio de Montalban',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/COLEGIO%20DE%20MONTALBAN.png',
  },
  {
    name: 'De La Salle Lipa',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/DE%20LA%20SALLE%20LIPA.png',
  },
  {
    name: 'De La Salle University - Dasmariñas',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/DE%20LA%20SALLE%20UNIVERSITY%20-%20DASMARI%C3%91AS.png',
  },
  {
    name: 'De La Salle University - Manila',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/DE%20LA%20SALLE%20UNIVERSITY%20-%20MANILA.png',
  },
  {
    name: 'Don Honoria',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/don%20honoria.png',
  },
  {
    name: 'Don Honorio Ventura State University - Main',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/DON%20HONORIO%20VENTURA%20STATE%20UNIVERSITY-%20MAIN.png',
  },
  {
    name: "Dr. Yanga's College Inc.",
    group: 'schools',
  },
  {
    name: 'Emilio Aguinaldo College Cavite',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/EMILIO%20AGUINALDO%20COLLEGE%20CAVITE.png',
  },
  {
    name: 'Eulogio "Amang" Rodriguez Institute of Science and Technology - Manila',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/EULOGIO%20_AMANG_%20RODRIGUEZ%20INSTITUTE%20OF%20SCIENCE%20AND%20TECHNOLOGY%20-%20MANILA.png',
  },
  {
    name: 'Filamer University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/filamerUniversity.jpg',
  },
  {
    name: 'Imus Institute of Science and Technology',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/IMUS%20INSTITUTE%20OF%20SCIENCE%20AND%20TECHNOLOGY.png',
  },
  {
    name: 'Lyceum of the Philippines University - Batangas',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/LYCEUM%20OF%20THE%20PHILIPPINES%20UNIVERSITY%20-%20BATANGAS.jpeg',
  },
  {
    name: 'Malolos Bulacan',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/malolos%20bulacan.jpg',
  },
  {
    name: 'Mapúa University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/MAP%C3%9AA%20UNIVERSITY.png',
  },
  {
    name: 'Our Lady of Fatima University - Antipolo Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/OUR%20LADY%20OF%20FATIMA%20UNIVERSITY%20-%20ANTIPOLO%20CAMPUS.png',
  },
  {
    name: 'Pamantasan ng Cabuyao',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/Pamantasan%20ng%20Cabuyao.png',
  },
  {
    name: 'Pamantasan ng Lungsod ng Maynila',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/PAMANTASAN%20NG%20LUNGSOD%20NG%20MAYNILA.jpeg',
  },
  {
    name: 'Pamantasan ng Lungsod ng Pasig',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/PAMANTASAN%20NG%20LUNGSOD%20NG%20PASIG.jpeg',
  },
  {
    name: 'Pateros Technological College',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/PATEROS%20TECHNOLOGICAL%20COLLEGE.png',
  },
  {
    name: 'Polytechnic University of the Philippines',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/POLYTECHNIC%20UNIVERSITY%20OF%20THE%20PHILIPPINES%20-.png',
  },
  {
    name: 'Polytechnic University of the Philippines - Santa Rosa Campus',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/POLYTECHNIC%20UNIVERSITY%20OF%20THE%20PHILIPPINES%20-%20SANTA%20ROSA%20CAMPUS.png',
  },
  {
    name: 'Quezon City University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/QUEZON%20CITY%20UNIVERSITY.webp',
  },
  {
    name: 'Saint Louis University',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/Saint_Louis_University_PH_Logo.png',
  },
  {
    name: 'San Pedro College of Business Administration',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/SAN%20PEDRO%20COLLEGE%20OF%20BUSINESS%20ADMINISTRATION.png',
  },
  {
    name: 'Southern Luzon State University - Lucban',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/SOUTHERN%20LUZON%20STATE%20UNIVERSITY%20-%20LUCBAN.gif',
  },
  {
    name: 'Universidad de Manila',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/Universidad_de_Manila_Logo.png',
  },
  {
    name: 'Westmead International School',
    group: 'schools',
    logo: 'https://eira.erovoutika.ph/school-partners/Westmead%20International%20School.jpg',
  },
  // Industry (8)
  {
    name: 'DepEd',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/deped.png',
  },
  {
    name: 'DICT',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/dict.png',
  },
  {
    name: 'DOST STARBOOKS',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/dost-starbooks.png',
  },
  {
    name: 'ILCDB',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/ilcdb.png',
  },
  {
    name: 'International Schooling',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/internationalschooling.png',
  },
  {
    name: 'Murata',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/murata.png',
  },
  {
    name: 'UBTECH',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/ubtech.png',
  },
  {
    name: 'ZMROBO',
    group: 'industry',
    logo: 'https://eira.erovoutika.ph/partners/zmrobo.png',
  },
  // Sponsors (14)
  {
    name: 'iWISE',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/iwise.png',
  },
  {
    name: 'Kaagapay ng Edukasyon',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/kagawaranngedukasyon.png',
  },
  {
    name: 'MRC',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/mrc.png',
  },
  {
    name: 'RoboSim',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/robosim.png',
  },
  {
    name: 'When In Manila',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/wheninmanila.png',
  },
  {
    name: 'Programa Genio',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/%20LOGO%20NEW%20Programa%20Genio.png',
  },
  {
    name: 'ABS-CBN Programa Genio',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/abscbnprogramgenio.png',
  },
  {
    name: 'Programa Genio Light Blue',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/Programa%20Genio%20(LIGHT%20BLUE).png',
  },
  {
    name: 'Stardust',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/stardust.png',
  },
  {
    name: 'WRC 2023',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/wrc2023.png',
  },
  {
    name: '12 Robotics Championship',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/12roboticschampionship.png',
  },
  {
    name: 'Fibonacci',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/fibonacci.png',
  },
  {
    name: 'J-SUMO Ultimate',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/jsumoultimate.png',
  },
  {
    name: 'Manila Bulletin',
    group: 'sponsors',
    logo: 'https://eira.erovoutika.ph/partners/manilabulletin.png',
  },
];

export const PARTNER_COUNTS = {
  schools: 39,
  industry: 8,
  sponsors: 14,
};

export const JOURNEY_QUIZ = {
  question: 'A line-following robot consistently overshoots sharp 90° turns on a dark track. Which adjustment improves corner tracking first?',
  options: [
    'Increase sensor polling frequency and add a differential PID derivative (D) term',
    'Replace the infrared array with a single ultrasonic distance sensor',
    'Set both drive motors to constant 100% PWM duty cycle',
  ],
  correctIndex: 0,
  explanation:
    'Increasing IR sensor sampling rate and tuning the derivative (D) gain dampens oscillation and lets the controller decelerate the inner wheel before overshooting.',
};

export const PROGRAMS: ProgramItem[] = [
  // Certifications (4)
  {
    id: 'cert-ai-robotics-l2',
    tab: 'certifications',
    title: 'AI Robotics & Electronics Level II',
    category: 'Robotics & Automation',
    price: 'Free',
    isFree: true,
    questions: 20,
    durationMinutes: 60,
    level: 'Intermediate',
    description:
      'Validate intermediate knowledge of microcontroller interfacing, sensor calibration, motor drivers, and applied AI logic for autonomous robotics.',
    outcomes: [
      'Design closed-loop sensor feedback circuits',
      'Calibrate IR, ultrasonic, and IMU modules',
      'Earn a QR-verifiable EIRA Level II microcredential',
    ],
    thumbnail: 'https://ebovftsvvxyqjcfqfglr.supabase.co/storage/v1/object/public/imagemanager/course-thumbnails/50233f77-d7d4-4249-b438-a1c8efb3befc.jpg',
    accentColor: '#1D4ED8',
  },
  {
    id: 'cert-ai-fundamentals',
    tab: 'certifications',
    title: 'AI Fundamentals Entry Level',
    category: 'AI & Machine Learning',
    price: 'PHP 1,000.00',
    questions: 45,
    durationMinutes: 60,
    level: 'Entry Level',
    description:
      'Core certification covering supervised learning, neural network basics, computer vision pipelines, and responsible AI deployment.',
    outcomes: [
      'Distinguish classification, regression, and clustering tasks',
      'Evaluate model precision, recall, and overfitting',
      'Apply edge-AI inference concepts to hardware projects',
    ],
    thumbnail: 'https://ebovftsvvxyqjcfqfglr.supabase.co/storage/v1/object/public/imagemanager/course-thumbnails/5dc0a39c-85a9-42c5-bf5e-e375e4894dca.png',
    accentColor: '#EA580C',
  },
  {
    id: 'cert-ai-robotics-entry',
    tab: 'certifications',
    title: 'AI Robotics Entry Level',
    category: 'Robotics & Automation',
    price: 'PHP 1,000.00',
    questions: 50,
    durationMinutes: 60,
    level: 'Entry Level',
    description:
      'Industry-aligned entry certification testing robotic kinematics, embedded C/Python fundamentals, and intelligent actuator control.',
    outcomes: [
      'Integrate vision and proximity sensors into control loops',
      'Write deterministic state machines for mobile robots',
      'Receive an employer-verifiable digital certificate',
    ],
    thumbnail: 'https://eira.erovoutika.ph/AiEntryLevelCard.jpg',
    accentColor: '#0F766E',
  },
  {
    id: 'cert-robotics-automation-entry',
    tab: 'certifications',
    title: 'Robotics and Automation Entry Level',
    category: 'Electronics',
    price: 'PHP 800.00',
    questions: 40,
    durationMinutes: 60,
    level: 'Entry Level',
    description:
      'Foundational assessment on industrial automation, PLC logic concepts, relays, actuators, and DC/stepper motor control.',
    outcomes: [
      'Read ladder logic and basic wiring schematics',
      'Select appropriate actuators and power regulators',
      'Demonstrate workplace safety for automated cells',
    ],
    thumbnail: 'https://ebovftsvvxyqjcfqfglr.supabase.co/storage/v1/object/public/imagemanager/course-thumbnails/f809cf34-b915-4f3e-8fb6-8795cc22a397.png',
    accentColor: '#4338CA',
  },

  // Training (3)
  {
    id: 'train-robotics-automation-pro',
    tab: 'training',
    title: 'Erovoutika Robotics & Automation Course',
    category: 'Robotics & Automation',
    price: 'PHP 29,950.00',
    originalPrice: 'PHP 35,000.00',
    questions: 60,
    durationMinutes: 120,
    level: 'Comprehensive Bootcamp',
    description:
      'Flagship instructor-led training covering full-stack robotics engineering, PLC/industrial automation, PCB prototyping, and capstone deployment.',
    outcomes: [
      'Build and program multi-sensor autonomous platforms',
      'Complete 1-on-1 lab reviews with EIRA engineers',
      'Includes certification exam voucher and CPD units',
    ],
    thumbnail: 'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
    accentColor: '#EA580C',
  },
  {
    id: 'train-ai-robotics-entry',
    tab: 'training',
    title: 'AI Robotics Entry Level Workshop',
    category: 'AI & Machine Learning',
    price: 'PHP 2,000.00',
    questions: 50,
    durationMinutes: 60,
    level: 'Entry Level',
    description:
      'Guided hands-on preparation track pairing video labs and circuit simulations to get learners exam-ready for AI Robotics Entry Level.',
    outcomes: [
      'Step-by-step microcontroller and sensor walkthroughs',
      'Timed mock assessments with instant explanations',
      'Direct pathway to the proctored certification exam',
    ],
    thumbnail: 'https://eira.erovoutika.ph/categories/ai.jpg',
    accentColor: '#1D4ED8',
  },
  {
    id: 'train-ai-robotics-l2-lab',
    tab: 'training',
    title: 'AI Robotics & Electronics Level II Lab',
    category: 'Electronics',
    price: 'Free',
    isFree: true,
    questions: 20,
    durationMinutes: 60,
    level: 'Intermediate',
    description:
      'Open-access practice lab focused on analog-to-digital conversion, PWM motor speed regulation, and circuit troubleshooting.',
    outcomes: [
      'Debug common breadboard and H-bridge wiring faults',
      'Practice oscilloscope and multimeter diagnostics',
      'Prepare for Level II microcredential assessment',
    ],
    thumbnail: 'https://eira.erovoutika.ph/categories/electronics.jpg',
    accentColor: '#0F766E',
  },

  // Online Review (3)
  {
    id: 'rev-ect-law',
    tab: 'review',
    title: 'ECT Board Review: Electronics Engineering Law',
    category: 'Electronics',
    price: 'PHP 2,000.00',
    questions: 50,
    durationMinutes: 45,
    level: 'Board Review',
    description:
      'Focused online review module for RA 9292, professional ethics, PEC provisions, and regulatory standards for aspiring Electronics Technicians.',
    outcomes: [
      'Master RA 9292 scope, penalties, and board rules',
      'Timed 50-item drills mirroring PRC exam pacing',
      'Detailed answer keys with statutory citations',
    ],
    thumbnail: 'https://ebovftsvvxyqjcfqfglr.supabase.co/storage/v1/object/public/imagemanager/course-thumbnails/103f70d7-9d28-4a23-bc89-06cea9b65ac9.png',
    accentColor: '#1D4ED8',
  },
  {
    id: 'rev-ect-electronics',
    tab: 'review',
    title: 'ECT Board Review: Core Electronics',
    category: 'Electronics',
    price: 'PHP 2,000.00',
    questions: 50,
    durationMinutes: 45,
    level: 'Board Review',
    description:
      'Intensive problem-solving drills on semiconductors, BJT/FET biasing, operational amplifiers, digital logic, and power supplies.',
    outcomes: [
      'Solve circuit analysis items under 54 seconds each',
      'Identify weak topics via automated score breakdowns',
      'Includes formula sheets and diagnostic retakes',
    ],
    thumbnail: 'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
    accentColor: '#EA580C',
  },
  {
    id: 'rev-ect-math',
    tab: 'review',
    title: 'ECT Board Review: Engineering Mathematics',
    category: 'Programming',
    price: 'PHP 2,000.00',
    questions: 50,
    durationMinutes: 45,
    level: 'Board Review',
    description:
      'Targeted math drills covering algebra, trigonometry, complex numbers, matrices, and basic calculus tailored for the ECT licensure exam.',
    outcomes: [
      'Build speed with calculator-ready solving techniques',
      'Review high-yield past board problem patterns',
      'Track accuracy across 5 timed mock sets',
    ],
    thumbnail: 'https://eira.erovoutika.ph/categories/programming.jpg',
    accentColor: '#0F766E',
  },

  // Competitions (20 eROBOLUTION rounds)
  ...(['Biology', 'Chemistry', 'Mathematics', 'Physics'] as const).flatMap((subject, sIdx) => {
    const compThumbnails = [
      'https://eira.erovoutika.ph/hero/sumo-arena.jpg',
      'https://eira.erovoutika.ph/hero/competition-track.jpg',
      'https://eira.erovoutika.ph/hero/robot-soccer.jpg',
      'https://eira.erovoutika.ph/hero/hands-on-sumo.jpg',
      'https://eira.erovoutika.ph/hero/erobot-electronics.jpg',
      'https://eira.erovoutika.ph/hero/erovoutika-booth.jpg',
      'https://eira.erovoutika.ph/hero/robotics-humanoid.jpg',
      'https://eira.erovoutika.ph/hero/automation-house.jpg',
      'https://eira.erovoutika.ph/categories/robotics.jpg',
      'https://eira.erovoutika.ph/categories/electronics.jpg',
      'https://eira.erovoutika.ph/categories/ai.jpg',
      'https://eira.erovoutika.ph/categories/programming.jpg',
    ];
    return [1, 2, 3, 4, 5].map((catNum, cIdx) => {
      const gradeMap = ['Grades 3–4', 'Grades 5–6', 'Grades 7–8', 'Grades 9–10', 'Grades 11–12'];
      const colors = ['#0F766E', '#1D4ED8', '#EA580C', '#4338CA'];
      return {
        id: `comp-erobolution-${subject.toLowerCase()}-c${catNum}`,
        tab: 'competitions' as const,
        title: `eROBOLUTION ${subject}, Category ${catNum}`,
        category: `${subject} (${gradeMap[cIdx]})`,
        price: 'Free',
        isFree: true,
        questions: 25,
        durationMinutes: 60,
        level: gradeMap[cIdx],
        description: `Official eROBOLUTION STEM & Robotics qualifying round in ${subject} for ${gradeMap[cIdx]} competitors nationwide.`,
        outcomes: [
          'Compete against top student teams across the Philippines',
          'Earn official eROBOLUTION participation & ranking badges',
          'Qualify for national robotics & STEM finals',
        ],
        thumbnail: compThumbnails[(sIdx * 5 + cIdx) % compThumbnails.length],
        accentColor: colors[sIdx],
      };
    });
  }),
];

export const CATEGORIES: CategoryField[] = [
  {
    id: 'robotics',
    name: 'Robotics & Automation',
    programCount: 5,
    description: 'Autonomous navigation, kinematics, PLC logic, and competition-grade mechatronics.',
    image: 'https://eira.erovoutika.ph/categories/robotics.jpg',
    targetTab: 'certifications',
    filterQuery: 'Robotics',
  },
  {
    id: 'cybersecurity',
    name: 'Cybersecurity',
    programCount: 3,
    description: 'Network defense, system hardening, and CompTIA-aligned security fundamentals.',
    image: 'https://eira.erovoutika.ph/categories/cybersecurity.jpg',
    targetTab: 'certifications',
    filterQuery: 'AI',
  },
  {
    id: 'electronics',
    name: 'Electronics',
    programCount: 8,
    description: 'Circuit design, sensor interfacing, PCB prototyping, and ECT board review.',
    image: 'https://eira.erovoutika.ph/categories/electronics.jpg',
    targetTab: 'review',
    filterQuery: 'Electronics',
  },
  {
    id: 'ai',
    name: 'AI & Machine Learning',
    programCount: 6,
    description: 'Applied machine learning, computer vision, and edge intelligence on embedded hardware.',
    image: 'https://eira.erovoutika.ph/categories/ai.jpg',
    targetTab: 'certifications',
    filterQuery: 'AI',
  },
  {
    id: 'iot',
    name: 'IoT & Embedded Systems',
    programCount: null,
    comingSoon: true,
    description: 'Connected telemetry, ESP32/STM32 firmware, and industrial MQTT pipelines.',
    image: 'https://eira.erovoutika.ph/categories/iot.jpg',
    targetTab: 'training',
    filterQuery: '',
  },
  {
    id: 'programming',
    name: 'Programming',
    programCount: 4,
    description: 'Python, C/C++ for microcontrollers, and algorithmic problem solving for STEM.',
    image: 'https://eira.erovoutika.ph/categories/programming.jpg',
    targetTab: 'competitions',
    filterQuery: '',
  },
];

export const ECOSYSTEM_NODES: EcosystemNode[] = [
  {
    id: 'ctc',
    name: 'CTC (CRABS)',
    subtitle: 'Competitive Robotics & Automation',
    description:
      'The Competitive Robotics & Automation Builders Series connects student teams to hardware kits, rulesets, and regional robotics qualifiers.',
    ctaLabel: 'Open Platform',
    url: 'https://www.robocrabs.com/',
    logo: 'https://eira.erovoutika.ph/ctc.png',
  },
  {
    id: 'erovoutika',
    name: 'Erovoutika.ph',
    subtitle: 'Corporate & Hardware R&D',
    description:
      'Our parent engineering organization delivering industrial automation solutions, academic lab equipment, and institutional partnerships.',
    ctaLabel: 'Visit Platform',
    url: 'https://erovoutika.ph/',
    logo: 'https://eira.erovoutika.ph/ero.png',
  },
  {
    id: 'robolutions',
    name: 'Robolutions',
    subtitle: 'National Robotics Event Hub',
    description:
      'Annual national and international robotics & ICT tournament bringing together schools, coaches, and industry judges.',
    ctaLabel: 'Open Event Hub',
    url: 'https://robolution.erovoutika.ph/home',
    logo: 'https://eira.erovoutika.ph/robolution.png',
  },
  {
    id: 'eramps',
    name: 'ERamps',
    subtitle: 'School-to-Arena Competition Track',
    description:
      'Structured school qualifiers and online STEM rounds hosted directly inside EIRA to prepare learners for live robotics arenas.',
    ctaLabel: 'Explore Competitions',
    targetTab: 'competitions',
  },
];

export const ENROLLMENT_STEPS = [
  {
    step: '01',
    title: 'Register your account',
    description: 'Sign up in under a minute as a Student, Instructor, or Competitor using your email.',
  },
  {
    step: '02',
    title: 'Choose a track & preview',
    description: 'Access your personal dashboard to track enrolled programs, mock scores, and earned badges.',
  },
  {
    step: '03',
    title: 'Pay securely via e-wallet',
    description: 'Start with free tracks or pay seamlessly via GCash, Maya, or local bank transfer.',
  },
  {
    step: '04',
    title: 'Access LMS & get certified',
    description: 'Complete self-paced modules, pass proctored exams, and download QR-verified credentials.',
  },
];

export const TESTIMONIALS: Testimonial[] = [
  {
    id: 't1',
    quote:
      'The timed ECT Electronics drills and step-by-step robotics labs helped me spot my weak topics weeks before my exam. Having everything in one dashboard saved me hours.',
    author: 'Marco Villanueva',
    role: 'BS Electronics Engineering Graduate',
    institution: 'Mapúa University',
    initials: 'MV',
    track: 'ECT Board Review & Level II',
  },
  {
    id: 't2',
    quote:
      'Our senior high robotics club used EIRA’s entry-level tracks to standardize how students learn sensors and PID control before competing at Robolutions.',
    author: 'Engr. Clarisse Mendoza',
    role: 'Robotics Team Coach & STEM Faculty',
    institution: 'De La Salle Lipa',
    initials: 'CM',
    track: 'AI Robotics Entry Level',
  },
  {
    id: 't3',
    quote:
      'Having CompTIA-aligned modules alongside PRC-accredited CPD programs makes EIRA a practical bridge between university coursework and actual industry readiness.',
    author: 'Prof. Rafael Santos',
    role: 'Industry-Academe Coordinator',
    institution: 'Partner University Network',
    initials: 'RS',
    track: 'Institutional Partner',
  },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-1',
    question: 'How do I get started with EIRA Academy?',
    answer:
      'Click "Start free trial" or "Sign up" to create a Student or Educator account. You can immediately enroll in free programs like AI Robotics & Electronics Level II or any eROBOLUTION qualifying round.',
  },
  {
    id: 'faq-2',
    question: 'What payment methods do you accept?',
    answer:
      'We accept GCash, Maya, and local Philippine bank transfers for paid certifications, bootcamps, and ECT online review modules. Free tracks require no payment details.',
  },
  {
    id: 'faq-3',
    question: 'Are EIRA certificates verifiable by employers and schools?',
    answer:
      'Yes. Every completed certification issues a digital microcredential with a unique verification ID and QR code so employers and universities can confirm authenticity.',
  },
  {
    id: 'faq-4',
    question: 'Is there a free trial or free program available?',
    answer:
      'Yes. AI Robotics & Electronics Level II (both the lab and certification) and all 20 eROBOLUTION competition rounds are free to access once you register.',
  },
  {
    id: 'faq-5',
    question: 'How does proctoring work for online exams?',
    answer:
      'Proctored exams run inside your browser with timed countdowns, randomized question banks, and focus-window monitoring to keep microcredentials credible.',
  },
  {
    id: 'faq-6',
    question: 'Can schools or universities enroll cohorts together?',
    answer:
      'Yes. Educators and school coordinators can request bulk seats, custom lab schedules, or institutional partnerships via the Contact form below.',
  },
];

export const CONTACT_TOPICS = [
  'General Inquiry',
  'AI Robotics Certifications',
  'Robotics & Automation Bootcamp',
  'ECT Online Board Review',
  'eROBOLUTION / ERamps Competitions',
  'Educator / Institutional Partnership',
  'CompTIA & PRC CPD Programs',
  'IoT & Embedded Systems Waitlist',
  'Payment & Billing Support',
  'Technical / LMS Support',
  'Sponsorship & Industry Collaboration',
];

export const LEGAL_DOCS: Record<LegalDocKey, LegalDoc> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Effective 2026 · Erovoutika International Academy',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'We collect account details you provide (name, email, school or organization, and selected learning track) plus assessment scores and certificate verification records.',
      },
      {
        heading: '2. How We Use Your Data',
        body: 'Your information is used to deliver LMS modules, administer timed exams, issue QR-verifiable certificates, and respond to support or partnership inquiries.',
      },
      {
        heading: '3. Data Protection & Contact',
        body: 'We never sell learner data to third parties. For data access or deletion requests, email erovoutika@gmail.com.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'Effective 2026 · Erovoutika International Academy',
    sections: [
      {
        heading: '1. Platform Access',
        body: 'Enrollment grants a personal, non-transferable license to access EIRA courseware, mock reviews, and competition rounds.',
      },
      {
        heading: '2. Academic & Exam Integrity',
        body: 'Proctored certification exams must be completed independently. Automated scraping, answer sharing, or proctoring bypass invalidates issued credentials.',
      },
      {
        heading: '3. Payments & Refunds',
        body: 'Paid training and review fees are confirmed upon e-wallet or bank verification. Schedule changes or institutional transfers can be arranged via support.',
      },
    ],
  },
  cookies: {
    title: 'Cookie Policy',
    updated: 'Effective 2026 · Erovoutika International Academy',
    sections: [
      {
        heading: '1. Essential Preferences',
        body: 'EIRA uses minimal browser storage to remember your light/dark theme preference, active session state, and enrolled demo tracks.',
      },
      {
        heading: '2. Managing Storage',
        body: 'You can clear site data or disable cookies in your browser settings at any time without blocking public catalog browsing.',
      },
    ],
  },
};
