export const DEPARTMENT_GROUPS = [
  {
    group: 'Computer Science & IT',
    departments: [
      { code: 'CSE', label: 'Computer Science and Engineering (CSE)' },
      { code: 'ISE', label: 'Information Science and Engineering (ISE / IT)' },
      { code: 'AI & ML', label: 'Artificial Intelligence and Machine Learning (AI & ML)' },
      { code: 'AI & DS', label: 'Artificial Intelligence and Data Science (AI & DS)' },
      { code: 'CYBER', label: 'Cyber Security Engineering' },
      { code: 'SE', label: 'Software Engineering' },
      { code: 'CCE', label: 'Computer and Communication Engineering (CCE)' },
    ],
  },
  {
    group: 'Electronics & Electrical',
    departments: [
      { code: 'ECE', label: 'Electronics and Communication Engineering (ECE)' },
      { code: 'EEE', label: 'Electrical and Electronics Engineering (EEE)' },
      { code: 'EE', label: 'Electrical Engineering (EE)' },
      { code: 'EIE', label: 'Electronics and Instrumentation Engineering (EIE)' },
      { code: 'ETC', label: 'Electronics and Telecommunication Engineering (ETC / ENTC)' },
    ],
  },
  {
    group: 'Mechanical, Manufacturing & Mobility',
    departments: [
      { code: 'ME', label: 'Mechanical Engineering (ME)' },
      { code: 'AUTO', label: 'Automobile / Automotive Engineering' },
      { code: 'AERO', label: 'Aerospace Engineering' },
      { code: 'AERON', label: 'Aeronautical Engineering' },
      { code: 'MECH', label: 'Mechatronics Engineering' },
      { code: 'ROBOTICS', label: 'Robotics and Automation Engineering' },
      { code: 'IPE', label: 'Industrial and Production Engineering' },
      { code: 'MARINE', label: 'Marine Engineering' },
    ],
  },
  {
    group: 'Civil & Infrastructure',
    departments: [
      { code: 'CE', label: 'Civil Engineering (CE)' },
      { code: 'STRUCT', label: 'Structural Engineering' },
      { code: 'ENV', label: 'Environmental Engineering' },
      { code: 'TRANS', label: 'Transportation Engineering' },
      { code: 'GEO', label: 'Geotechnical Engineering' },
      { code: 'ARCH', label: 'Architectural Engineering' },
    ],
  },
  {
    group: 'Chemical, Materials & Earth Sciences',
    departments: [
      { code: 'CHEM', label: 'Chemical Engineering' },
      { code: 'PETRO', label: 'Petroleum Engineering' },
      { code: 'MME', label: 'Metallurgical and Materials Engineering' },
      { code: 'MINING', label: 'Mining Engineering' },
      { code: 'CERAMIC', label: 'Ceramic Engineering' },
      { code: 'POLYMER', label: 'Polymer / Plastics Engineering' },
    ],
  },
  {
    group: 'Bio, Agricultural & Specialized Domains',
    departments: [
      { code: 'BIOTECH', label: 'Biotechnology Engineering' },
      { code: 'BIOMED', label: 'Biomedical Engineering' },
      { code: 'AGRI', label: 'Agricultural Engineering' },
      { code: 'FOOD', label: 'Food Technology / Food Engineering' },
      { code: 'TEXTILE', label: 'Textile Engineering' },
      { code: 'NUCLEAR', label: 'Nuclear Engineering' },
      { code: 'ENERGY', label: 'Energy / Renewable Energy Engineering' },
    ],
  },
];

export const ALL_DEPARTMENTS = DEPARTMENT_GROUPS.flatMap((g) => g.departments);
