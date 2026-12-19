import { SituationalQueryMode } from './unifiedOrchestrator';
import { LanguageCode, TaskCategory } from './types';
import { detectTranslationIntent } from './voiceNlpEngine';

function extractPrimaryTopic(query: string, responseText: string): string {
  const headingMatch = /^#{1,3}\s+([^\n]{3,64})/m.exec(responseText);
  if (headingMatch?.[1]) {
    const cleaned = headingMatch[1]
      .replace(/[*_`[\]()]/g, '')
      .replace(/^(overview|summary|introduction|answer|निष्कर्ष|परिचय)\s*[:—-]?\s*/i, '')
      .split(/\s*[:—]\s*/)[0]
      .trim();
    if (cleaned.length >= 3 && cleaned.length <= 44 && !/^(verified|local|search engine)/i.test(cleaned)) {
      return cleaned;
    }
  }

  const strippedQuery = query
    .replace(/[?!.,।]+/g, ' ')
    .replace(
      /\b(what is|what are|explain|define|how to|how does|tell me about|compare|write|create|kya hai|kya hota hai|samjhao|batao|likho|banao|please|kripya|bhai|mujhe|ek)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();

  if (strippedQuery.length >= 3 && strippedQuery.length <= 44) {
    return strippedQuery;
  }
  const words = strippedQuery.split(' ').filter(Boolean).slice(0, 4).join(' ');
  return words.length >= 3 ? words : '';
}

export function buildSmartFollowUps(params: {
  query: string;
  responseText: string;
  category: TaskCategory;
  language: LanguageCode;
  situationalMode?: SituationalQueryMode;
}): string[] {
  const { query, responseText, category, language, situationalMode } = params;
  const trimmedReply = responseText.trim();
  if (!trimmedReply || trimmedReply.length < 24) return [];

  if (situationalMode === 'assistant_identity') {
    if (language === 'hindi') {
      return [
        'मेरे लिए एक 7-दिन का प्रोडक्टिविटी प्लान बनाओ',
        'क्वांटम कंप्यूटिंग को आसान उदाहरण से समझाओ',
        'मेरा कोड रिव्यू करके सुधार सुझाओ',
      ];
    }
    if (language === 'hinglish') {
      return [
        'Mera ek 7-day study ya work plan banao',
        'Ek real-world coding problem solve karke dikhao',
        'Aaj ki important tech news summarize karo',
      ];
    }
    return [
      'Help me plan a project roadmap with budget trade-offs',
      'Explain a complex topic in simple steps with a table',
      'Review or debug a piece of code with edge cases',
    ];
  }

  if (situationalMode === 'conversational_casual') {
    return [];
  }

  const translationIntent = detectTranslationIntent(query);
  if (translationIntent.isTranslationRequest) {
    if (language === 'hindi') {
      return [
        'इसे अधिक विनम्र (formal) और स्वाभाविक रूप में लिखो',
        'इसी वाक्य को Hinglish में भी बताओ',
        'इसके उच्चारण (pronunciation) के आसान टिप्स दो',
      ];
    }
    if (language === 'hinglish') {
      return [
        'Ise thoda aur formal aur polite tone mein translate karo',
        'Iska simple pronunciation guide aur Hinglish version do',
        'Iske 2-3 natural daily-life alternatives batao',
      ];
    }
    return [
      'Provide a more formal or polite version of this translation',
      'Show the natural Hinglish conversational equivalent too',
      'Explain any cultural nuance or pronunciation tip',
    ];
  }

  const topic = extractPrimaryTopic(query, trimmedReply);
  const hasTable = /\|.+\|\n\|[\s:-]+\|/.test(trimmedReply);

  if (category === 'coding') {
    if (language === 'hindi') {
      return [
        topic ? `${topic} के लिए यूनिट टेस्ट लिखो` : 'इसके लिए यूनिट टेस्ट लिखो',
        'इसमें edge cases और error handling कैसे मजबूत करें?',
        'इसकी time और space complexity समझाओ',
      ];
    }
    if (language === 'hinglish') {
      return [
        topic ? `${topic} ke liye unit tests likh do` : 'Is code ke liye unit tests likh do',
        'Edge cases aur performance optimize karne ke tarike batao',
        'Iska ek clean working example step-by-step dikhao',
      ];
    }
    return [
      topic ? `Write unit tests covering edge cases for ${topic}` : 'Write unit tests for edge cases',
      'How can we optimize performance and error handling here?',
      'Walk through a concrete example step by step',
    ];
  }

  if (category === 'mathematics') {
    if (language === 'hindi') {
      return [
        'इस गणना को दूसरे उदाहरण के साथ समझाओ',
        'इसमें कौन-सा सूत्र (formula) लगा, विस्तार से बताओ',
        'अगर मान 20% बढ़ जाए तो नया परिणाम क्या होगा?',
      ];
    }
    if (language === 'hinglish') {
      return [
        'Iska formula aur shortcut step-by-step samjhao',
        'Ek aur practical example se verify karke dikhao',
        'Agar numbers 20% change hon toh naya result kya hoga?',
      ];
    }
    return [
      'Show the underlying formula and intuition step by step',
      'Verify with a second practical numerical example',
      'How does the result change if inputs increase by 20%?',
    ];
  }

  if (category === 'planning_decision') {
    if (language === 'hindi') {
      return [
        'सभी विकल्पों की तुलना एक स्पष्ट टेबल में दिखाओ',
        'इसके मुख्य जोखिम (risks) और उनसे बचाव के उपाय बताओ',
        'पहले 30 दिनों की action checklist तैयार करो',
      ];
    }
    if (language === 'hinglish') {
      return [
        !hasTable ? 'Options ka comparison table format mein dikhao' : 'Har option ke main risks aur mitigation batao',
        'Iske liye step-by-step 30-day action checklist banao',
        'Budget aur timeline kam karne ka best tarika kya hoga?',
      ];
    }
    return [
      !hasTable ? 'Compare these options in a clear decision table' : 'Identify the biggest risks and how to mitigate them',
      'Turn this into a prioritized 30-day action checklist',
      'What assumptions matter most if constraints tighten?',
    ];
  }

  if (language === 'hindi') {
    return [
      topic ? `${topic} का एक सरल वास्तविक उदाहरण दो` : 'इसे एक सरल उदाहरण से समझाओ',
      !hasTable ? 'मुख्य बिंदुओं को तुलनात्मक टेबल में दिखाओ' : 'इस विषय के सबसे आम मिथक या गलतियाँ क्या हैं?',
      'संबंधित अगले 3 महत्वपूर्ण सवाल सुझाओ',
    ];
  }

  if (language === 'hinglish') {
    return [
      topic ? `${topic} ko ek real-life example se samjhao` : 'Ise ek simple real-life example se samjhao',
      !hasTable ? 'Key points aur pros-cons table mein dikhao' : 'Isme sabse common mistakes kya hoti hain?',
      'Is topic par aage aur deep mein kya jaanna chahiye?',
    ];
  }

  return [
    topic ? `Give a concrete real-world example of ${topic}` : 'Illustrate this with a concrete real-world example',
    !hasTable ? 'Summarize the key trade-offs in a comparison table' : 'What are the most common misconceptions or pitfalls here?',
    topic ? `What should I learn next after ${topic}?` : 'What are the key takeaways to remember?',
  ];
}
