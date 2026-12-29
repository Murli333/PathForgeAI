// Who built PathForge. Shown in the closing section (components/Contact.tsx) and the footer.
// Taken from the owner's resume and portfolio; the owner chose to show these publicly.
// The phone number on the resume is deliberately left out.

export interface OwnerProject {
  name: string;
  summary: string;
  stack: string[];
  status?: 'In progress';
  repo?: string; // left out on purpose for work not yet public (Nexent)
  demo?: string;
  current?: boolean; // this app
}

export const OWNER = {
  name: 'Murli Mishra',
  handle: 'Murli333',
  title: 'B.Tech Computer Science (AI) · Pranveer Singh Institute of Technology',
  bio:
    'Builds backend services and AI applications: REST APIs with FastAPI and Node.js, MongoDB, and LLM-based ' +
    'agentic workflows. 850+ problems solved on LeetCode and a 4-star HackerRank rating in Python and C++.',
  portfolio: 'https://playful-capybara-9690c9.netlify.app/',
  github: 'https://github.com/Murli333',
  linkedin: 'https://www.linkedin.com/in/murli-mishra-ab0705332/',
  email: 'mishramurli76@gmail.com',
  repo: 'https://github.com/Murli333/PathForgeAI',
  projects: [
    {
      name: 'PathForge',
      summary:
        'Career resilience system: semantic job matching with Sentence-Transformers and FAISS, skill-gap roadmaps, ' +
        'AI-exposure scoring with Gemini, and an India-first Job Hunter agent.',
      stack: ['Python', 'FastAPI', 'FAISS', 'spaCy', 'Gemini', 'React'],
      repo: 'https://github.com/Murli333/PathForgeAI',
      current: true,
    },
    {
      name: 'Nexent',
      summary:
        'AI complaint management platform for customers, sellers and admins, with an NLP service that sorts complaints ' +
        'and reads sentiment per product aspect. Final-year team project.',
      stack: ['React', 'Spring Boot', 'PostgreSQL', 'FastAPI', 'scikit-learn', 'AWS'],
      status: 'In progress',
    },
    {
      name: 'Agentic AI Chatbot Framework',
      summary: 'Local conversational AI on TinyLlama-1.1B-Chat, with GPU-accelerated inference for offline use.',
      stack: ['Python', 'Transformers', 'TinyLlama', 'PyTorch', 'Accelerate'],
      status: 'In progress',
      repo: 'https://github.com/Murli333/Tiny-Llama-chatbot-v1-',
    },
    {
      name: 'CineMatch',
      summary: 'Movie recommendation system built with machine learning, served as a Streamlit app.',
      stack: ['Python', 'scikit-learn', 'Pandas', 'Streamlit'],
      repo: 'https://github.com/Murli333/Movie-recommendation-System-CineMatch-',
      // Demo (https://cinematch21333.streamlit.app/) asks visitors to sign in to Streamlit, so it isn't linked.
      // Add `demo:` back once the app is public.
    },
  ] as OwnerProject[],
} as const;
