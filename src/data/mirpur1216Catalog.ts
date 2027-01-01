export type LandmarkCategory =
  | 'education'
  | 'worship'
  | 'healthcare'
  | 'market_civic'
  | 'residential_ngo';

export interface FeaturedLandmarkSpec {
  order: number;
  osmId: string;
  nameEn: string;
  nameBn: string;
  area: 'Mirpur 10' | 'Mirpur 11' | 'Pallabi' | 'Benaroshi Polli';
  category: LandmarkCategory;
  address: string;
  buildingTag: string;
  summaryBn: string;
  phone?: string;
  hours?: string;
}

export interface MirpurScenario {
  id: string;
  titleBn: string;
  titleEn: string;
  subtitleBn: string;
  stopOrders: number[];
}

export const LANDMARK_CATEGORY_LABELS: Record<
  LandmarkCategory,
  { en: string; bn: string; colorHex: string }
> = {
  education: {
    en: 'Education',
    bn: 'শিক্ষা প্রতিষ্ঠান',
    colorHex: '#2563eb',
  },
  worship: {
    en: 'Worship',
    bn: 'মসজিদ ও উপাসনালয়',
    colorHex: '#059669',
  },
  healthcare: {
    en: 'Healthcare',
    bn: 'স্বাস্থ্যসেবা ও ফার্মেসি',
    colorHex: '#dc2626',
  },
  market_civic: {
    en: 'Market & Civic',
    bn: 'বাজার ও নাগরিক সেবা',
    colorHex: '#d97706',
  },
  residential_ngo: {
    en: 'Housing & NGO',
    bn: 'আবাসন ও উন্নয়ন সংস্থা',
    colorHex: '#7c3aed',
  },
};

export const FEATURED_1216_LANDMARKS: FeaturedLandmarkSpec[] = [
  {
    order: 1,
    osmId: 'way/367802311',
    nameEn: 'Mirpur Girls Ideal School and College',
    nameBn: 'মিরপুর গার্লস আইডিয়াল স্কুল এন্ড কলেজ',
    area: 'Mirpur 10',
    category: 'education',
    address: 'Block-B, Mirpur Road -10, Dhaka 1216',
    buildingTag: 'school',
    summaryBn:
      'মিরপুর রোড-১০ ও ব্লক-বি সংলগ্ন সুপরিচিত বালিকা বিদ্যালয় ও কলেজ।',
    hours: 'রবি–বৃহঃ ০৮:০০–১৫:০০',
  },
  {
    order: 2,
    osmId: 'way/367805059',
    nameEn: 'Baitul Kuddus Jame Masjid',
    nameBn: 'বাইতুল ফালাহ কুদ্দুস জামে মসজিদ',
    area: 'Mirpur 10',
    category: 'worship',
    address: 'Block-B, Mirpur Road -10, Dhaka 1216',
    buildingTag: 'mosque / yes',
    summaryBn:
      'মিরপুর রোড-১০ ব্লক-বি এলাকায় অবস্থিত প্রধান সুন্নি জামে মসজিদ।',
  },
  {
    order: 3,
    osmId: 'way/367805423',
    nameEn: 'Darland International School and College',
    nameBn: 'ডারল্যান্ড ইন্টারন্যাশনাল স্কুল এন্ড কলেজ',
    area: 'Mirpur 10',
    category: 'education',
    address: 'House 5, Block B, Section 10, Road 11, Mirpur 10, Dhaka 1216',
    buildingTag: 'school',
    summaryBn:
      'সেকশন ১০ ব্লক-বি রোড ১১-তে অবস্থিত ৫ তলা ক্যাম্পাসবিশিষ্ট স্কুল এন্ড কলেজ।',
    hours: 'রবি–বৃহঃ ০৮:৩০–১৫:০০',
  },
  {
    order: 4,
    osmId: 'way/369346314',
    nameEn: 'Gethshimani Baptist Church',
    nameBn: 'গেৎশিমানি ব্যাপ্টিস্ট চার্চ',
    area: 'Mirpur 10',
    category: 'worship',
    address: 'Section 10 / Pallabi Corridor, Dhaka 1216',
    buildingTag: 'house',
    summaryBn:
      'মিরপুর ১০–পল্লবী সংলগ্ন এলাকায় অবস্থিত স্থানীয় ব্যাপ্টিস্ট গির্জা।',
  },
  {
    order: 5,
    osmId: 'way/369642165',
    nameEn: 'Baitul Falah Mosque',
    nameBn: 'বাইতুল ফালাহ',
    area: 'Mirpur 10',
    category: 'worship',
    address: 'Mirpur 10 Neighborhood Block, Dhaka 1216',
    buildingTag: 'mosque',
    summaryBn:
      'স্থানীয় আবাসিক ব্লকের প্রাণকেন্দ্রে অবস্থিত জামে মসজিদ ও ধর্মীয় কেন্দ্র।',
  },
  {
    order: 6,
    osmId: 'way/370401012',
    nameEn: 'City Corporation Market',
    nameBn: 'সিটি কর্পোরেশন মার্কেট',
    area: 'Mirpur 11',
    category: 'market_civic',
    address: 'Kachabazar Road, Mirpur 11, Dhaka 1216',
    buildingTag: 'construction',
    summaryBn:
      'কাঁচাবাজার রোডে ঢাকা সিটি কর্পোরেশন পরিচালিত ৫ তলা নির্মাণাধীন মার্কেট ভবন।',
  },
  {
    order: 7,
    osmId: 'way/371605106',
    nameEn: 'SEEP',
    nameBn: 'সিপ (SEEP)',
    area: 'Mirpur 11',
    category: 'residential_ngo',
    address: 'House 5, Block C, Line 11, Road 10, Mirpur 11, Dhaka 1216',
    buildingTag: 'house',
    summaryBn:
      'শিক্ষা ও সামাজিক উন্নয়নমূলক প্রতিষ্ঠান, ৬ তলা ভবনে পরিচালিত।',
    phone: '+8801729150969',
    hours: 'রবি–বৃহঃ ০৯:০০–১৭:০০',
  },
  {
    order: 8,
    osmId: 'way/372784749',
    nameEn: 'Green Heart Cadet School',
    nameBn: 'গ্রিন হার্ট ক্যাডেট স্কুল',
    area: 'Pallabi',
    category: 'education',
    address: '10/D, Paris Road, Pallabi, Mirpur, Dhaka 1216',
    buildingTag: 'apartments',
    summaryBn:
      'প্যারিস রোড পল্লবী এলাকায় ডাবল-শিফটে পরিচালিত ক্যাডেট স্কুল।',
    phone: '+8801937275236',
    hours: 'শনি–বুধ ০৭:০০–১৮:০০, বৃহঃ ০৭:০০–১২:০০',
  },
  {
    order: 9,
    osmId: 'way/373163705',
    nameEn: '3 No Ward Counselor Office',
    nameBn: '৩ নং ওয়ার্ড কাউন্সিলর অফিস',
    area: 'Pallabi',
    category: 'market_civic',
    address: 'Ward 3 Civic Zone, Mirpur, Dhaka 1216',
    buildingTag: 'industrial',
    summaryBn:
      'ডিএনসিসি ৩ নং ওয়ার্ডের নাগরিক সেবা ও স্থানীয় প্রশাসনিক কার্যালয়।',
  },
  {
    order: 10,
    osmId: 'way/373394363',
    nameEn: 'Madrasatun Nur Al Islamia Dhaka',
    nameBn: 'মাদ্রাসাতুন নুর আল ইসলামিয়া ঢাকা',
    area: 'Mirpur 11',
    category: 'education',
    address: 'House 4, Block C, Road 19, Avenue 5, Mirpur 11, Dhaka 1216',
    buildingTag: 'yes',
    summaryBn:
      'অ্যাভিনিউ ৫ রোড ১৯ ব্লক-সি-তে অবস্থিত ইসলামী শিক্ষাপ্রতিষ্ঠান।',
    hours: 'প্রতিদিন ০৭:০০–১০:০০',
  },
  {
    order: 11,
    osmId: 'way/373788406',
    nameEn: 'Mirpur Imperial School',
    nameBn: 'মিরপুর ইম্পেরিয়াল স্কুল',
    area: 'Mirpur 11',
    category: 'education',
    address: 'House 3, Block C, Line 14, Road 11, Mirpur 11, Dhaka 1216',
    buildingTag: 'school',
    summaryBn:
      'মিরপুর ১১ ব্লক-সি লাইন ১৪ রোড ১১-তে অবস্থিত সহশিক্ষা বিদ্যালয়।',
    phone: '+8801674308153',
    hours: 'শনি–বুধ ০৮:০০–১৪:০০',
  },
  {
    order: 12,
    osmId: 'way/374514991',
    nameEn: 'Masjid-E-Baitul Mamur',
    nameBn: 'মসজিদ-ই-বাইতুল মামুর',
    area: 'Mirpur 10',
    category: 'worship',
    address: '15, Line 2, Mirpur, Dhaka 1216',
    buildingTag: 'mosque',
    summaryBn:
      'লাইন ২-এর ১৫ নম্বর হোল্ডিংয়ে অবস্থিত ৪ তলা জামে মসজিদ।',
  },
  {
    order: 13,
    osmId: 'way/374728500',
    nameEn: 'Nurjahan Dental Care',
    nameBn: 'নূরজাহান ডেন্টাল কেয়ার',
    area: 'Benaroshi Polli',
    category: 'healthcare',
    address:
      'Avenue-1, Block-B, Section-10, Gate no 1, Benaroshi Polli Market, Mirpur-10',
    buildingTag: 'apartments',
    summaryBn:
      'বেনারশী পল্লী মার্কেট গেট-১ (টপ চয়েস-এর বিপরীতে) অবস্থিত ডেন্টাল ক্লিনিক।',
    phone: '+8801911761347',
    hours: '১০:০০–১৭:০০',
  },
  {
    order: 14,
    osmId: 'way/374785028',
    nameEn: 'Shosti Health Care',
    nameBn: 'স্বস্তি হেলথ কেয়ার',
    area: 'Mirpur 10',
    category: 'healthcare',
    address: 'Lane-3, Block-B, Shahid Abu Taleb School Road, Mirpur-10, 1216',
    buildingTag: 'house',
    summaryBn:
      'শহীদ আবু তালেব স্কুল রোড লেন-৩-এ শিশু, গাইনি ও হৃদরোগ চিকিৎসা কেন্দ্র।',
    phone: '+8801834219737',
    hours: '০৯:০০–১৮:০০ (শুক্রবার বন্ধ)',
  },
  {
    order: 15,
    osmId: 'way/374788662',
    nameEn: 'Mahbub Pharmacy',
    nameBn: 'মাহবুব ফার্মেসি',
    area: 'Benaroshi Polli',
    category: 'healthcare',
    address: 'Section-10, Block-A, Line-1, Pallabi Mirpur, Benaroshi Polli',
    buildingTag: 'yes',
    summaryBn:
      'বেনারশী পল্লী ব্লক-এ লাইন-১-এ চিকিৎসক কনসাল্টেশনসহ ফার্মেসি।',
    hours: '১৮:৩০–২১:০০ (শুক্রবার বন্ধ)',
  },
  {
    order: 16,
    osmId: 'way/374789083',
    nameEn: 'Green Homeo Pharmacy',
    nameBn: 'গ্রিন হোমিও ফার্মেসি',
    area: 'Mirpur 10',
    category: 'healthcare',
    address: '18/1, Block A, Line 10, Mirpur 10, Dhaka 1216',
    buildingTag: 'apartments',
    summaryBn:
      'ব্লক-এ লাইন ১০-এ অবস্থিত হোমিওপ্যাথিক চিকিৎসালয় ও ফার্মেসি।',
    hours: '০৯:০০–২১:০০ (সোম ও শুক্র বন্ধ)',
  },
  {
    order: 17,
    osmId: 'way/374898701',
    nameEn: 'Mamataj Mahal',
    nameBn: 'মমতাজ মহল',
    area: 'Mirpur 10',
    category: 'residential_ngo',
    address: 'Mirpur 10 / Pallabi Residential Block, Dhaka 1216',
    buildingTag: 'house',
    summaryBn:
      '৩ তলা ইটের তৈরি স্থানীয় পরিচিত আবাসিক ভবন (মমতাজ মহল)।',
  },
  {
    order: 18,
    osmId: 'way/374896314',
    nameEn: 'Baitul Azam Jame Masjid',
    nameBn: 'বাইতুল আজম জামে মসজিদ',
    area: 'Mirpur 10',
    category: 'worship',
    address: 'Mirpur 10–11 Residential Block, Dhaka 1216',
    buildingTag: 'house',
    summaryBn:
      'পাড়ার আবাসিক ভবনগুলোর মাঝে অবস্থিত বাইতুল আজম জামে মসজিদ।',
  },
  {
    order: 19,
    osmId: 'way/374899346',
    nameEn: 'Tahmina Homeo Hall',
    nameBn: 'তাহমিনা হোমিও হল',
    area: 'Mirpur 11',
    category: 'healthcare',
    address:
      'House 17, Block C, Line 15, Road 11, Section 11, Paris Road, Mirpur 11',
    buildingTag: 'yes',
    summaryBn:
      'প্যারিস রোড সেকশন ১১ ব্লক-সি লাইন ১৫-তে অবস্থিত হোমিও ফার্মেসি।',
    phone: '+8801724833548',
    hours: '১০:০০–১৩:০০, ১৭:০০–২২:০০',
  },
  {
    order: 20,
    osmId: 'way/374962792',
    nameEn: 'Brac Safe Save Prokolpo',
    nameBn: 'ব্রাক সেফ সেভ প্রকল্প',
    area: 'Mirpur 11',
    category: 'residential_ngo',
    address: 'Line 3/2, Kachabazar Road, Paris Road, Mirpur 11, Dhaka 1216',
    buildingTag: 'yes',
    summaryBn:
      'প্যারিস রোড ও কাঁচাবাজার রোড সংলগ্ন ব্র্যাকের আর্থিক ও সামাজিক প্রকল্প অফিস।',
    phone: '+8801922547791',
    hours: 'রবি–বৃহঃ ০৮:০০–১৭:৩০',
  },
  {
    order: 21,
    osmId: 'way/374964367',
    nameEn: 'Mirpur Udayan School and College',
    nameBn: 'মিরপুর উদয়ন স্কুল এন্ড কলেজ',
    area: 'Mirpur 10',
    category: 'education',
    address: 'Block 10/D, Road 28, Mirpur 10, Dhaka 1216',
    buildingTag: 'school',
    summaryBn:
      'ব্লক ১০/ডি রোড ২৮-এ খেলার মাঠসহ ৫ তলা স্কুল এন্ড কলেজ।',
    phone: '+8801712065667',
    hours: 'শনি–বৃহঃ ০৭:০০–১৭:৩০',
  },
  {
    order: 22,
    osmId: 'way/375237017',
    nameEn: 'Best Buy Benaroshi Polli',
    nameBn: 'বেস্ট বাই বেনারশী পল্লী',
    area: 'Benaroshi Polli',
    category: 'market_civic',
    address: 'এভিনিউ ১, Benaroshi Polli, Mirpur-10, Dhaka 1216',
    buildingTag: 'yes',
    summaryBn:
      'বেনারশী পল্লী এভিনিউ-১-এ গৃহস্থালি সামগ্রীর বাণিজ্যিক শোরুম।',
  },
  {
    order: 23,
    osmId: 'way/375669178',
    nameEn: 'Madhumati',
    nameBn: 'মধুমতী',
    area: 'Mirpur 10',
    category: 'residential_ngo',
    address: '15, Line 15, Mirpur 10, Dhaka 1216',
    buildingTag: 'house',
    summaryBn:
      'লাইন ১৫-এর ১৫ নম্বর হোল্ডিংয়ে অবস্থিত ৫ তলা ইটের আবাসিক ভবন।',
  },
];

export const MIRPUR_1216_SCENARIOS: MirpurScenario[] = [
  {
    id: 'education-worship-loop',
    titleBn: 'শিক্ষা ও মসজিদ পরিক্রমা',
    titleEn: 'School & Mosque Loop',
    subtitleBn:
      'মিরপুর ১০, প্যারিস রোড ও মিরপুর ১১-এর স্কুল ও মসজিদগুলো ঘুরে দেখুন (৮ স্টপ)',
    stopOrders: [1, 2, 3, 5, 8, 11, 10, 21],
  },
  {
    id: 'benaroshi-health-run',
    titleBn: 'বেনারশী ও স্বাস্থ্যসেবা রুট',
    titleEn: 'Benaroshi & Healthcare Run',
    subtitleBn:
      'বেনারশী পল্লী মার্কেট, ফার্মেসি ও প্যারিস রোডের ক্লিনিক ট্যুর (৭ স্টপ)',
    stopOrders: [22, 13, 14, 15, 16, 19, 20],
  },
  {
    id: 'full-1216-survey',
    titleBn: 'সম্পূর্ণ ১২১৬ এলাকার ২৩-পয়েন্ট সফর',
    titleEn: 'Complete 23-Landmark Survey',
    subtitleBn:
      'মিরপুর ১০–১১, পল্লবী ও বেনারশী পল্লীর ২৩টি স্থাপনা ও আশেপাশের ভবন পরিদর্শন',
    stopOrders: [
      1, 2, 3, 4, 5, 12, 13, 22, 14, 15, 16, 17, 18, 21, 23, 8, 9, 6, 20, 19,
      11, 7, 10,
    ],
  },
];
