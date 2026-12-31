export type ImageStyle =
  | 'Realistic'
  | '3D Illustration'
  | 'Cartoon'
  | 'Digital Art'
  | 'Educational Illustration'
  | 'Technical Diagram';

export type ImageAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';

export interface ImageIntentResult {
  isImageRequest: boolean;
  isCombinedTextAndImage: boolean;
  prompt: string;
  style: ImageStyle;
  aspectRatio: ImageAspectRatio;
  originalMessage: string;
}

export const ALLOWED_IMAGE_STYLES = new Set<ImageStyle>([
  'Realistic',
  '3D Illustration',
  'Cartoon',
  'Digital Art',
  'Educational Illustration',
  'Technical Diagram',
]);

export const ALLOWED_IMAGE_ASPECT_RATIOS = new Set<ImageAspectRatio>([
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
]);

// Explicit action verbs paired with visual deliverables
const ACTION_VISUAL_RE =
  /\b(generate|create|draw|make|produce|render|illustrate|design|sketch|paint|visualize|visualise)\s+(?:me\s+)?(?:an?|the|some|my|its|this)?\s*(?:(?:3d|2d|realistic|photorealistic|cartoon|anime|digital|educational|technical|detailed|simple|clean|modern|colorful|colourful|minimal|labeled|labelled|animated|flat|vector|isometric|annotated|high[- ]quality)\s+){0,4}(image|picture|photo|illustration|diagram|poster|chart|infographic|flowchart|drawing|sketch|visual|artwork|render|architecture\s+diagram|block\s+diagram|mind\s*map)\b/i;

const DIRECT_DRAW_VISUALIZE_RE =
  /^\s*(?:please\s+)?(?:draw|sketch|visualize|visualise|illustrate)\s+(?:the\s+|a\s+|an\s+|me\s+)?(.{4,})/i;

// Combined: "Explain X and generate/create/draw its diagram/image"
const COMBINED_CLAUSE_RE =
  /\b(explain|describe|define|summarize|summarise|compare|list|what\s+is|tell\s+me\s+about|how\s+does)\b[\s\S]+?\b(?:and|then|also|with)\s+(?:generate|create|draw|make|sketch|illustrate|visualize|visualise|show\s+me)\s+(?:an?|the|its|a\s+clear|a\s+simple|a\s+detailed)?\s*(?:(?:3d|2d|realistic|cartoon|digital|educational|technical)\s+){0,2}(?:image|diagram|illustration|poster|chart|infographic|flowchart|sketch|visual|drawing|picture)\b/i;

// Pure informational / definitional questions mentioning visual words (MUST NOT trigger image gen)
const PURE_QUESTION_RE =
  /^\s*(?:what|who|where|when|why|how|which|can\s+you\s+explain|explain|define|describe|tell\s+me\s+about|compare|difference\s+between)\b/i;

export function detectImageStyle(text: string): ImageStyle {
  const lower = text.toLowerCase();
  if (/\b3d\b|3-d|three[- ]dimensional|isometric|rendered/.test(lower)) {
    return '3D Illustration';
  }
  if (/\b(diagram|flowchart|architecture|block\s+diagram|uml|er\s+diagram|osi\s+model|schema|circuit|network\s+topology)\b/.test(lower)) {
    return 'Technical Diagram';
  }
  if (/\b(realistic|photorealistic|lifelike|photo\s+of|photograph)\b/.test(lower)) {
    return 'Realistic';
  }
  if (/\b(cartoon|comic|animated|anime|chibi|playful)\b/.test(lower)) {
    return 'Cartoon';
  }
  if (/\b(digital\s+art|cyberpunk|neon|concept\s+art|artwork|painting|abstract)\b/.test(lower)) {
    return 'Digital Art';
  }
  return 'Educational Illustration';
}

export function detectImageAspectRatio(text: string): ImageAspectRatio {
  const lower = text.toLowerCase();
  // Explicit numeric aspect ratios always take precedence over descriptive words
  if (/\b16:9\b/.test(lower)) return '16:9';
  if (/\b9:16\b/.test(lower)) return '9:16';
  if (/\b4:3\b/.test(lower)) return '4:3';
  if (/\b3:4\b/.test(lower)) return '3:4';

  if (/\b(widescreen|wide|landscape|banner|presentation|slide|horizontal)\b/.test(lower)) {
    return '16:9';
  }
  if (/\b(vertical|portrait|poster|story|mobile\s+wallpaper|tall)\b/.test(lower)) {
    return '9:16';
  }
  return '1:1';
}

/**
 * Deterministically detects action-oriented image generation intent.
 * Never triggers on ordinary informational questions mentioning words like "image".
 */
export function detectImageGenerationIntent(rawMessage: string): ImageIntentResult {
  const originalMessage = (rawMessage ?? '').trim();
  const base: ImageIntentResult = {
    isImageRequest: false,
    isCombinedTextAndImage: false,
    prompt: originalMessage,
    style: detectImageStyle(originalMessage),
    aspectRatio: detectImageAspectRatio(originalMessage),
    originalMessage,
  };

  if (originalMessage.length < 6) return base;

  // 1. Check combined text + image request FIRST (e.g. "Explain the OSI model and generate its diagram.")
  if (COMBINED_CLAUSE_RE.test(originalMessage)) {
    const cleaned = originalMessage
      .replace(/\s*\b(?:and|then|also)\s+(?:generate|create|draw|make|sketch|illustrate|visualize|visualise|show\s+me)\s+(?:an?|the|its)\s+(?:image|diagram|illustration|poster|chart|infographic|flowchart|sketch|visual|drawing|picture)\s*\.?\s*$/i, '')
      .replace(/^\s*(?:please\s+)?(?:explain|describe|define|summarize|summarise|tell\s+me\s+about)\s+(?:the\s+)?/i, '')
      .replace(/\bits\b/i, 'it')
      .trim();

    return {
      isImageRequest: true,
      isCombinedTextAndImage: true,
      prompt: cleaned ? `${originalMessage} (focus visual on: ${cleaned})` : originalMessage,
      style: detectImageStyle(originalMessage),
      aspectRatio: detectImageAspectRatio(originalMessage),
      originalMessage,
    };
  }

  // 2. Reject pure informational questions like "What is an image generator?"
  if (
    PURE_QUESTION_RE.test(originalMessage) &&
    !/\b(?:and|also|then)\s+(?:generate|create|draw|make|sketch|render|illustrate|visualize|visualise)\b/i.test(
      originalMessage,
    )
  ) {
    return base;
  }

  // 3. Explicit action verb + visual deliverable
  if (ACTION_VISUAL_RE.test(originalMessage)) {
    return {
      ...base,
      isImageRequest: true,
      isCombinedTextAndImage: false,
    };
  }

  // 4. Direct imperative draw/sketch/visualize commands
  const direct = DIRECT_DRAW_VISUALIZE_RE.exec(originalMessage);
  if (direct && direct[1]) {
    // Avoid false positive like "draw a conclusion" or "draw attention"
    if (/\b(conclusion|conclusions|attention|comparison|parallel|distinction|line\s+between)\b/i.test(direct[1])) {
      return base;
    }
    return {
      ...base,
      isImageRequest: true,
      isCombinedTextAndImage: false,
    };
  }

  return base;
}

/**
 * Enhances the student's description cleanly with style & readability cues
 * while keeping the exact requested subject intact.
 */
export function enhanceEducationalImagePrompt(
  prompt: string,
  style: ImageStyle,
): string {
  const styleGuidance: Record<ImageStyle, string> = {
    Realistic:
      'photorealistic lighting, crisp detail, clean natural composition, no watermark',
    '3D Illustration':
      'clean modern 3D isometric illustration, soft studio lighting, smooth shading, vibrant educational blue and purple accents, clean background',
    Cartoon:
      'friendly colorful educational cartoon illustration, clear outlines, cheerful academic style, easy for students to understand',
    'Digital Art':
      'polished modern digital art illustration, balanced colors, crisp focal subject, high visual clarity',
    'Educational Illustration':
      'clear student-friendly educational textbook illustration, uncluttered layout, crisp visual elements, clean bright background, easy-to-read labels where appropriate',
    'Technical Diagram':
      'clean flat technical architecture diagram, crisp boxes and directional arrows, structured hierarchy, high contrast, minimal uncluttered white background, readable engineering layout',
  };

  return `${prompt.trim()}. Visual style: ${style} (${styleGuidance[style]}). Safe, academic, student-appropriate illustration. Avoid watermarks or offensive content.`;
}
