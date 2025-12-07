import { GoogleGenAI, Type } from "@google/genai";
import { GenerationSettings, GeneratedContent, ComplianceResult } from "../types";

const apiKey = process.env.API_KEY;

// Initialize the client
const ai = new GoogleGenAI({ apiKey: apiKey });

const modelId = "gemini-2.5-flash";

const handleGenAIError = (error: any): never => {
  console.error("Gemini API Error:", error);
  let message = "An unexpected error occurred.";
  
  if (error instanceof Error) {
    message = error.message;
    if (message.includes("API key")) {
      message = "Invalid API Key. Please check your configuration.";
    } else if (message.includes("429")) {
      message = "You are sending requests too quickly. Please wait a moment.";
    } else if (message.includes("503")) {
      message = "The AI service is temporarily unavailable. Please try again later.";
    } else if (message.includes("SAFETY")) {
      message = "The request was blocked due to safety settings. Please modify your input.";
    }
  }
  
  throw new Error(message);
};

export const generateCommunication = async (
  rawText: string,
  settings: GenerationSettings
): Promise<GeneratedContent> => {
  if (!apiKey) {
    throw new Error("API Key is missing. Please set the API_KEY environment variable.");
  }

  const systemInstruction = `
    You are IntcommAI, a world-class internal communications expert used by Fortune 500 HR and Leadership teams.
    Your goal is to transform raw, unstructured input (notes, bullet points, rough drafts) into polished, professional internal communications.
    
    Principles:
    1. Clarity: Eliminate jargon and ambiguity.
    2. Engagement: Use active voice and compelling structure.
    3. Appropriateness: Strictly adhere to the requested tone.
    4. Formatting: Use Markdown for the body content (headers, bolding, lists).
    5. Language: Output the content in the requested target language seamlessly.
  `;

  const prompt = `
    Task: Draft an internal communication based on the following raw input.
    
    Configuration:
    - Format: ${settings.format}
    - Tone: ${settings.tone}
    - Target Audience: ${settings.targetAudience}
    - Output Language: ${settings.language}
    
    Raw Input:
    """
    ${rawText}
    """
    
    Please provide:
    1. Three distinct, engaging subject line options (in ${settings.language}).
    2. The full body content formatted in clean Markdown (in ${settings.language}).
    3. A 1-sentence summary of the message (in ${settings.language}).
    4. A recommended Call to Action (CTA) button text or instruction (in ${settings.language}).
  `;

  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subjectLines: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "Three catchy and relevant subject line options."
            },
            content: {
              type: Type.STRING,
              description: "The main body of the communication in Markdown format."
            },
            summary: {
              type: Type.STRING,
              description: "A one-sentence summary of the update."
            },
            callToAction: {
              type: Type.STRING,
              description: "A clear, short call to action phrase."
            }
          },
          required: ["subjectLines", "content", "summary", "callToAction"]
        }
      }
    });

    if (!response.text) {
      throw new Error("No response received from Gemini.");
    }

    const data = JSON.parse(response.text) as GeneratedContent;
    return data;

  } catch (error) {
    handleGenAIError(error);
  }
};

export const checkCompliance = async (
  content: string,
  tone: string
): Promise<ComplianceResult> => {
  if (!apiKey) {
    throw new Error("API Key is missing.");
  }

  const systemInstruction = `
    You are a Corporate Compliance & Brand Voice Officer. 
    Your job is to review internal communications for legal risks, HR compliance issues, and brand consistency.
    
    Look for:
    1. Absolute guarantees (e.g., "We promise no layoffs") - these are risky.
    2. Discriminatory or non-inclusive language.
    3. Jargon that alienates employees.
    4. Tone mismatch (e.g., overly casual slang in a professional update).
  `;

  const prompt = `
    Analyze the following internal communication text for compliance and tone issues.
    
    Intended Tone: ${tone}
    
    Text to Analyze:
    """
    ${content}
    """
    
    Return a JSON object with:
    - score: 0-100 (100 is perfectly safe/compliant)
    - status: 'Safe', 'Warning', or 'Critical'
    - overallFeedback: A brief summary of the check.
    - issues: An array of specific issues found.
  `;

  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.INTEGER },
            status: { type: Type.STRING, enum: ["Safe", "Warning", "Critical"] },
            overallFeedback: { type: Type.STRING },
            issues: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phrase: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  suggestion: { type: Type.STRING },
                  severity: { type: Type.STRING, enum: ["low", "medium", "high"] }
                }
              }
            }
          }
        }
      }
    });

    if (!response.text) {
      throw new Error("No response received from Gemini for compliance check.");
    }

    return JSON.parse(response.text) as ComplianceResult;
  } catch (error) {
    handleGenAIError(error);
  }
};