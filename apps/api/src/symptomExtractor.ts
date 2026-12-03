import type {
  LanguageCode,
  SymptomCategory,
  SymptomItem,
  SymptomStatus,
} from '@vinexa/shared';

interface SymptomRule {
  id: string;
  label: string;
  pattern: RegExp;
}

const primaryRules: SymptomRule[] = [
  {
    id: 'chest-pain',
    label: 'Chest pain',
    pattern:
      /\bchest pain\b|ఛాతి నొప్పి|ఛాతీ నొప్పి|सीने में दर्द|छाती में दर्द|மார்பு வலி|நெஞ்சு வலி|ಎದೆ ನೋವು|ಎದೆಯ ನೋವು/iu,
  },
  {
    id: 'shortness-of-breath',
    label: 'Difficulty breathing',
    pattern:
      /\b(?:shortness of breath|difficulty breathing|breathless)\b|శ్వాస తీసుకోవడంలో ఇబ్బంది|ఊపిరి పీల్చుకోవడంలో ఇబ్బంది|सांस लेने में तकलीफ|साँस लेने में दिक्कत|மூச்சுத்திணறல்|மூச்சு விடுவதில் சிரமம்|ಉಸಿರಾಟದ ತೊಂದರೆ|ಉಸಿರಾಡಲು ಕಷ್ಟ/iu,
  },
  {
    id: 'headache',
    label: 'Headache',
    pattern: /\bheadaches?\b|తలనొప్పి|सिरदर्द|सिर दर्द|தலைவலி|ತಲೆನೋವು/iu,
  },
  {
    id: 'fever',
    label: 'Fever',
    pattern: /\bfevers?\b|జ్వరం|बुखार|காய்ச்சல்|ಜ್ವರ/iu,
  },
  {
    id: 'cough',
    label: 'Cough',
    pattern: /\bcough(?:ing)?\b|దగ్గు|खाँसी|खांसी|இருமல்|ಕೆಮ್ಮು/iu,
  },
  {
    id: 'rash',
    label: 'Rash',
    pattern: /\brashes?\b|దద్దుర్లు|चकत्ते|दाने|சொறி|தடிப்பு|ದದ್ದು/iu,
  },
  {
    id: 'dizziness',
    label: 'Dizziness',
    pattern: /\bdizz(?:y|iness)\b|తలతిరగడం|चक्कर|தலைசுற்றல்|ತಲೆಸುತ್ತು/iu,
  },
  {
    id: 'confusion',
    label: 'Confusion',
    pattern: /\bconfus(?:ed|ion)\b|గందరగోళం|भ्रम|குழப்பம்|ಗೊಂದಲ/iu,
  },
  {
    id: 'nausea',
    label: 'Nausea',
    pattern: /\bnausea\b|వికారం|मतली|குமட்டல்|ವಾಕರಿಕೆ/iu,
  },
  {
    id: 'vomiting',
    label: 'Vomiting',
    pattern: /\bvomit(?:ing)?\b|వాంతి|उल्टी|வாந்தி|ವಾಂತಿ/iu,
  },
  {
    id: 'diarrhea',
    label: 'Diarrhea',
    pattern:
      /\bdiarrh(?:ea|oea)\b|విరేచనాలు|दस्त|வயிற்றுப்போக்கு|அதிசாரம்|ಅತಿಸಾರ/iu,
  },
];

const riskFactorRules: SymptomRule[] = [
  {
    id: 'diabetes',
    label: 'Diabetes',
    pattern: /\bdiabetes\b|మధుమేహం|మధుమేహ|मधुमेह|நீரிழிவு|ಮಧುಮೇಹ/iu,
  },
  {
    id: 'asthma',
    label: 'Asthma',
    pattern: /\basthma\b|ఆస్తమా|दमा|ஆஸ்துமா|ಆಸ್ತಮಾ/iu,
  },
  {
    id: 'hypertension',
    label: 'High blood pressure',
    pattern:
      /\b(?:hypertension|high blood pressure)\b|అధిక రక్తపోటు|उच्च रक्तचाप|உயர் இரத்த அழுத்தம்|ಅಧಿಕ ರಕ್ತದೊತ್ತಡ/iu,
  },
  {
    id: 'pregnancy',
    label: 'Pregnancy',
    pattern:
      /\b(?:pregnant|pregnancy)\b|గర్భవతి|గర్భం|गर्भवती|गर्भावस्था|கர்ப்பம்|கர்ப்பிணி|ಗರ್ಭಿಣಿ|ಗರ್ಭಧಾರಣೆ/iu,
  },
  {
    id: 'heart-disease',
    label: 'Heart disease',
    pattern: /\bheart disease\b|గుండె జబ్బు|हृदय रोग|இதய நோய்|ಹೃದಯ ಕಾಯಿಲೆ/iu,
  },
];

const knownMedications = [
  'paracetamol',
  'acetaminophen',
  'ibuprofen',
  'aspirin',
  'metformin',
  'insulin',
  'amoxicillin',
  'cetirizine',
];

const denialAfterPatterns: Record<LanguageCode, RegExp> = {
  en: /^\s*(?:no|absent|not\s+(?:present|having|experiencing))\b/i,
  te: /^\s*(?:లేదు|లేవు|కాదు)(?:\s|[.,!?]|$)/u,
  hi: /^\s*(?:नहीं|नही)(?:\s|[.,!?]|$)/u,
  ta: /^\s*(?:இல்லை|கிடையாது|இல்ல)(?:\s|[.,!?]|$)/u,
  kn: /^\s*(?:ಇಲ್ಲ|ಇಲ್ಲದೆ)(?:\s|[.,!?]|$)/u,
};

const categoryDefaults: Record<SymptomCategory, string> = {
  primarySymptoms: 'Not mentioned',
  onsetDuration: 'Onset or duration not mentioned',
  severity: 'Severity not mentioned',
  currentMedications: 'Current medication not mentioned',
  allergiesRiskFactors: 'Not mentioned',
};

function isExplicitlyDenied(
  transcript: string,
  matchIndex: number,
  matchLength: number,
  language: LanguageCode,
): boolean {
  const sentencePrefix =
    transcript.slice(0, matchIndex).split(/[.!?;]/).pop() ?? '';
  const suffix =
    transcript
      .slice(matchIndex + matchLength)
      .split(/[.!?;]/, 1)[0] ?? '';

  if (denialAfterPatterns[language].test(suffix)) {
    return true;
  }
  if (/\bnot\s+$/i.test(sentencePrefix)) {
    return true;
  }

  const negationPattern =
    /\b(?:no|without|deny|denies|denied|don't have|doesn't have|do not have|does not have|don't take|doesn't take|do not take|does not take|not having|not experiencing)\b/gi;
  let latestNegation: RegExpExecArray | null = null;
  let negation = negationPattern.exec(sentencePrefix);
  while (negation) {
    latestNegation = negation;
    negation = negationPattern.exec(sentencePrefix);
  }

  if (!latestNegation) {
    return false;
  }

  const followingText = sentencePrefix
    .slice(latestNegation.index + latestNegation[0].length)
    .trim();
  if (/[,.]|\b(?:but|however|although)\b/i.test(followingText)) {
    return false;
  }

  return followingText.split(/\s+/).filter(Boolean).length <= 5;
}

function makeItem(
  category: SymptomCategory,
  id: string,
  label: string,
  status: SymptomStatus,
): SymptomItem {
  return { id: `${category}-${id}`, category, label, status };
}

function unknownItem(
  category: SymptomCategory,
  id = 'unknown',
  label = categoryDefaults[category],
): SymptomItem {
  return makeItem(category, id, label, 'Unknown');
}

function findMentions(pattern: RegExp, transcript: string): RegExpMatchArray[] {
  const flags = pattern.flags.includes('g')
    ? pattern.flags
    : `${pattern.flags}g`;
  return Array.from(
    transcript.matchAll(new RegExp(pattern.source, flags)),
  );
}

function mentionStatus(
  transcript: string,
  matches: RegExpMatchArray[],
  language: LanguageCode,
): SymptomStatus {
  const statuses = matches.map((match) =>
    isExplicitlyDenied(
      transcript,
      match.index ?? 0,
      match[0].length,
      language,
    )
      ? 'Denied'
      : 'Confirmed',
  );

  return statuses.every((status) => status === statuses[0])
    ? statuses[0]
    : 'Unknown';
}

function matchRule(
  transcript: string,
  category: SymptomCategory,
  rule: SymptomRule,
  language: LanguageCode,
): SymptomItem {
  const matches = findMentions(rule.pattern, transcript);
  return matches.length > 0
    ? makeItem(
        category,
        rule.id,
        rule.label,
        mentionStatus(transcript, matches, language),
      )
    : unknownItem(category, rule.id, rule.label);
}

function extractTextItem(
  transcript: string,
  category: SymptomCategory,
  id: string,
  labelPrefix: string,
  pattern: RegExp,
  language: LanguageCode,
): SymptomItem {
  const matches = findMentions(pattern, transcript);
  return matches.length > 0
    ? makeItem(
        category,
        id,
        `${labelPrefix}: ${matches.map((match) => match[0]).join('; ')}`,
        mentionStatus(transcript, matches, language),
      )
    : unknownItem(category, id);
}

function extractMedications(
  transcript: string,
  language: LanguageCode,
): SymptomItem[] {
  const noneMentioned = findMentions(
    /\b(?:no current medication|no medications?|not taking (?:any )?medications?|(?:don't|doesn't|do not|does not) take (?:any )?medications?|(?:take|taking) no (?:current )?(?:medications?|medicine))\b|మందులు లేవు|మందులు తీసుకోవడం లేదు|कोई दवा नहीं|दवाई नहीं|மருந்து இல்லை|மருந்துகள் இல்லை|ಔಷಧಿ ಇಲ್ಲ|ಔಷಧಿಗಳಿಲ್ಲ/iu,
    transcript,
  );
  if (noneMentioned.length > 0) {
    return [
      makeItem(
        'currentMedications',
        'none-reported',
        'No current medications reported',
        'Denied',
      ),
    ];
  }

  const mentions = knownMedications.flatMap((medication) => {
    const matches = findMentions(new RegExp(`\\b${medication}\\b`, 'gi'), transcript);
    return matches.length > 0
      ? [
          makeItem(
            'currentMedications',
            medication,
            medication,
            mentionStatus(transcript, matches, language),
          ),
        ]
      : [];
  });
  if (mentions.length > 0) {
    return mentions;
  }

  const genericMention =
    /\b(?:currently\s+)?(?:taking|take|on)\s+(?:my\s+)?([a-z][a-z0-9-]*(?:\s+[a-z][a-z0-9-]*){0,2})/i.exec(
      transcript,
    );
  const genericMedicationTerms = new Set([
    'medicine',
    'medication',
    'medications',
    'none',
    'nothing',
    'no',
  ]);
  if (
    genericMention?.index !== undefined &&
    genericMention[1] &&
    !genericMedicationTerms.has(genericMention[1].toLowerCase())
  ) {
    return [
      makeItem(
        'currentMedications',
        'medication-reported',
        genericMention[1],
        isExplicitlyDenied(
          transcript,
          genericMention.index,
          genericMention[0].length,
          language,
        )
          ? 'Denied'
          : 'Confirmed',
      ),
    ];
  }

  return [unknownItem('currentMedications')];
}

function extractAllergies(
  transcript: string,
  language: LanguageCode,
): SymptomItem[] {
  const noAllergies = findMentions(
    /\bno known allergies\b|\bno allergies\b|అలెర్జీలు లేవు|అలర్జీలు లేవు|कोई एलर्जी नहीं|एलर्जी नहीं है|ஒவ்வாமை இல்லை|அலர்ஜி இல்லை|ಅಲರ್ಜಿ ಇಲ್ಲ|ಯಾವುದೇ ಅಲರ್ಜಿ ಇಲ್ಲ/iu,
    transcript,
  );
  const positiveAllergy = findMentions(
    /\ballergic to\b|\b(?:have|has)\s+(?:a\s+)?drug allergy\b|అలెర్జీ ఉంది|అలర్జీ ఉంది|एलर्जी है|ஒவ்வாமை உள்ளது|அலர்ஜி உள்ளது|ಅಲರ್ಜಿ ಇದೆ/iu,
    transcript,
  );
  const allergyStatus: SymptomStatus =
    noAllergies.length > 0 && positiveAllergy.length > 0
      ? 'Unknown'
      : noAllergies.length > 0
        ? 'Denied'
        : positiveAllergy.length > 0
          ? mentionStatus(transcript, positiveAllergy, language)
          : 'Unknown';
  const allergyLabel =
    allergyStatus === 'Denied'
      ? 'No allergies reported'
      : allergyStatus === 'Confirmed'
        ? 'Allergy mentioned'
        : 'Allergies not mentioned or unclear';

  return [
    makeItem('allergiesRiskFactors', 'allergy-status', allergyLabel, allergyStatus),
    ...riskFactorRules.map((rule) =>
      matchRule(transcript, 'allergiesRiskFactors', rule, language),
    ),
  ];
}

export function extractSymptoms(
  transcript: string,
  language: LanguageCode = 'en',
): SymptomItem[] {
  const onsetPattern =
    /\b(?:for\s+)?(?:(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|a few|several)\s+(?:hours?|days?|weeks?|months?)|yesterday|today|last night|since\s+\w+)\b|(?:\d+\s*(?:గంటలు|రోజులు|వారాలు|నెలలు)|నిన్న|ఈ రోజు)|(?:\d+\s*(?:घंटे|दिन|सप्ताह|महीने)|(?:एक|दो|तीन)\s*(?:घंटे|दिन|सप्ताह|महीने)|कल|आज)|(?:\d+\s*(?:மணி நேரம்|நாட்கள்|வாரங்கள்|மாதங்கள்)|(?:ஒன்று|இரண்டு|மூன்று)\s*(?:நாட்கள்|வாரங்கள்|மாதங்கள்)|நேற்று|இன்று)|(?:\d+\s*(?:ಗಂಟೆಗಳು|ದಿನಗಳು|ವಾರಗಳು|ತಿಂಗಳು)|(?:ಒಂದು|ಎರಡು|ಮೂರು)\s*(?:ದಿನಗಳು|ವಾರಗಳು|ತಿಂಗಳು)|ನಿನ್ನೆ|ಇಂದು)/iu;
  const severityPattern =
    /\b(?:mild|moderate|severe|slight)\b|తేలికపాటి|మధ్యస్థ|తీవ్రమైన|हल्का|मध्यम|गंभीर|லேசான|மிதமான|கடுமையான|ಸೌಮ್ಯ|ಮಧ್ಯಮ|ತೀವ್ರ/iu;

  return [
    ...primaryRules.map((rule) =>
      matchRule(transcript, 'primarySymptoms', rule, language),
    ),
    extractTextItem(
      transcript,
      'onsetDuration',
      'onset',
      'Onset / duration',
      onsetPattern,
      language,
    ),
    extractTextItem(
      transcript,
      'severity',
      'severity',
      'Severity',
      severityPattern,
      language,
    ),
    ...extractMedications(transcript, language),
    ...extractAllergies(transcript, language),
  ];
}
