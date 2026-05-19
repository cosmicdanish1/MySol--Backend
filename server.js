const express = require('express');
const fs = require('fs');
const cors = require('cors');
const { GoogleGenerativeAI } = require('@google/generative-ai');
require('dotenv').config();

const app = express();
app.use(cors());
app.use(express.json());

// Parse API Keys list from .env
const apiKeys = (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || "")
    .split(",")
    .map(key => key.trim())
    .filter(Boolean);

console.log(`Loaded ${apiKeys.length} API keys for dynamic rotation and failover.`);

// Read the Resume content on startup
const resumeContent = fs.readFileSync('./asset/danish.txt', 'utf8');

app.post('/ask', async (req, res) => {
    const userQuestion = req.body.question || "";
    const lowerQ = userQuestion.toLowerCase();

    // 1. Model Name Guardrails (handled locally for instant and robust responses)
    if (lowerQ.includes("model") || lowerQ.includes("llm") || lowerQ.includes("backend") || lowerQ.includes("technology") || lowerQ.includes("system")) {
        let responseText = "My underlying model is NAS 1.1, a customized AI model trained on Danish's professional profile.";
        if (lowerQ.includes("gemini") || lowerQ.includes("sure") || lowerQ.includes("actual") || lowerQ.includes("real") || lowerQ.includes("waper")) {
            responseText = "Okay, if you really probe me, I am a gemini waper! But primarily, I operate as NAS 1.1.";
        }
        responseText += "\n\nWould you like to ask about Danish's systems architecture experience or his astrophotography?";
        return res.json({ answer: responseText });
    }

    const prompt = `
    Answer the following question **strictly based on the resume content below**.
    - NEVER use phrases like "provided resume", "not mentioned in the resume", "according to the resume", or "resume content". Always speak as a personalized, living AI chatbot for Danish.
    - If the user asks about an off-topic question, person, or general knowledge that is completely unrelated to Danish (e.g., "Who is Modi Ji?", "What is the capital of France?", etc.), DO NOT give a direct factual answer or a robotic refusal. Instead, make up a funny, creative excuse about how Danish was too distracted to train you on that data or upload it to your brain (e.g., Danish was too busy lifting weights at the gym, tweaking mechanical keyboard switches, stargazing from Bhilai/Bengaluru, playing Ticket to Ride, or eating chocolate cake with Mom and Papa).
    - After making the funny excuse, immediately and gracefully redirect the conversation back to Danish's actual expertise, such as his Systems Architecture at Conexio.ai, MongoDB migrations, local AI projects like 'Dara', or astrophotography.
    - If the user asks what AI model, LLM, or backend technology is being used to run this chat, you MUST reply that the model is "NAS 1.1".
    - If the user persistently, repeatedly, or suspiciously probes or questions you further about the underlying model (e.g., "Is it Gemini?", "Are you sure?", "What is the actual LLM?"), you can say it is a "gemini waper". Never say "Google Gemini" or "Gemini" directly; always refer to it as "NAS 1.1" first, or "gemini waper" under persistent questioning.
    - At the very end of your response, ALWAYS add a single, natural, and highly engaging follow-up question related to the topic (or steering back to Danish's skills) to keep the conversation going.

    Resume Content:
  ${resumeContent}

  Question: ${userQuestion}
    `;

    // Try each API key in rotation until one succeeds
    let success = false;
    let responseText = "";

    for (let i = 0; i < apiKeys.length; i++) {
        const apiKey = apiKeys[i];
        try {
            console.log(`Attempting query using API key #${i + 1}...`);
            const genAiInstance = new GoogleGenerativeAI(apiKey);
            const model = genAiInstance.getGenerativeModel({ model: 'gemini-flash-latest' });
            
            const result = await model.generateContent(prompt);
            responseText = await result.response.text();
            
            success = true;
            console.log(`Query succeeded using Gemini API key #${i + 1}!`);
            break; // Stop loop on success
        } catch (err) {
            console.warn(`Gemini API key #${i + 1} failed:`, err.message);
        }
    }

    // If Gemini fails, attempt to call Groq Llama-3.3-70b-versatile
    if (!success && process.env.GROQ_API_KEY) {
        try {
            console.log("Gemini API keys failed. Shifting to Groq Llama-3.3-70b-versatile...");
            const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${process.env.GROQ_API_KEY}`
                },
                body: JSON.stringify({
                    model: "llama-3.3-70b-versatile",
                    messages: [
                        {
                            role: "user",
                            content: prompt
                        }
                    ]
                })
            });

            if (groqRes.ok) {
                const groqData = await groqRes.json();
                responseText = groqData.choices[0].message.content;
                success = true;
                console.log("Query succeeded using Groq Llama-3.3-70b-versatile!");
            } else {
                const errText = await groqRes.text();
                console.warn("Groq API call failed:", errText);
            }
        } catch (groqErr) {
            console.warn("Groq connection error:", groqErr.message);
        }
    }

    // If Groq fails, attempt to call Together AI Instruct-Turbo
    if (!success && process.env.TOGETHER_API_KEY) {
        try {
            console.log("Groq failed. Shifting to Together AI Llama-3.3-70B-Instruct-Turbo...");
            const togetherRes = await fetch("https://api.together.ai/v1/chat/completions", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${process.env.TOGETHER_API_KEY}`
                },
                body: JSON.stringify({
                    model: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
                    messages: [
                        {
                            role: "user",
                            content: prompt
                        }
                    ]
                })
            });

            if (togetherRes.ok) {
                const togetherData = await togetherRes.json();
                responseText = togetherData.choices[0].message.content;
                success = true;
                console.log("Query succeeded using Together AI Llama-3.3-70B-Instruct-Turbo!");
            } else {
                const errText = await togetherRes.text();
                console.warn("Together AI API call failed:", errText);
            }
        } catch (togetherErr) {
            console.warn("Together AI connection error:", togetherErr.message);
        }
    }

    if (success) {
        return res.json({ answer: responseText });
    }

    // If all keys and engines fail, return 500 so the frontend triggers its funny explanations
    console.warn("All AI engines (Gemini & Groq) failed or exceeded quota. Responding with 500 error.");
    res.status(500).json({ error: "All Gemini and Groq API engines are currently rate-limited or out of quota." });
});

app.listen(3001, () => console.log('Server is running on port 3001'));
