
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import { GoogleGenAI, Type, Chat, GenerateContentResponse } from "@google/genai";
import { jsPDF } from "jspdf";

// =================================================================================================
// TYPE DEFINITIONS
// =================================================================================================

interface Answer {
    answer: any;
    skipped: boolean;
}

interface Answers {
    [key: number]: Answer;
}

interface Question {
    id: number;
    section: string;
    tier: 'MUST ANSWER' | 'SHOULD ANSWER' | 'NICE TO ANSWER';
    text: string;
    guidance: string;
    type: 'textarea' | 'text' | 'rating' | 'checkbox' | 'radio';
    options?: (string | number)[];
}

interface ActionableWeakness {
    headline: string;
    description: string;
    cta: string;
    toolId: 'competitor-matrix' | 'pitch-perfector' | 'co-pilot-chat';
}

interface Feedback {
    strengths: string[];
    weaknesses: ActionableWeakness[];
}

// =================================================================================================
// CONSTANTS
// =================================================================================================

const TIER_CLASS_MAP: { [key: string]: string } = {
    'MUST ANSWER': 'tier-must',
    'SHOULD ANSWER': 'tier-should',
    'NICE TO ANSWER': 'tier-nice',
};

const TIER_POINTS: { [key: string]: number } = { 'MUST ANSWER': 3, 'SHOULD ANSWER': 2, 'NICE TO ANSWER': 1 };

const questions: Question[] = [
    // Market & Customer
    { id: 1, type: 'textarea', section: 'Market & Customer', tier: 'MUST ANSWER', text: 'What are the 3 best alternatives to this solution? What is the top reason a potential customer might choose not to adopt this solution or might switch to an alternative?', guidance: 'Think about direct competitors, indirect solutions (like spreadsheets), and the status quo. Be honest about your weaknesses.' },
    { id: 2, type: 'textarea', section: 'Market & Customer', tier: 'MUST ANSWER', text: 'What triggers the search for your solution?', guidance: 'Describe the event or pain point that makes a customer realize they need something like your product. For example: "A security breach" or "Exceeding data limits".' },
    { id: 3, type: 'text', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'What are the jobs to be done?', guidance: 'From the customer\'s perspective, what functional and emotional goals are they trying to achieve? What progress are they trying to make in their life or work?' },
    { id: 4, type: 'textarea', section: 'Market & Customer', tier: 'MUST ANSWER', text: 'Who are the closest competitors or alternative solutions in the market, and in what scenarios might those alternatives be a better fit?', guidance: 'Acknowledge where competitors excel. This shows market awareness. For example: "Competitor X is better for small teams with no budget".' },
    { id: 5, type: 'textarea', section: 'Market & Customer', tier: 'NICE TO ANSWER', text: 'On sales calls, what do you spend the most time explaining?', guidance: 'This often reveals a complexity in your product or a misconception in the market that your messaging needs to address more clearly.' },
    { id: 6, type: 'textarea', section: 'Market & Customer', tier: 'NICE TO ANSWER', text: 'What are the common drawbacks and misconceptions?', guidance: 'Be upfront about what your product is not. For example: "A common misconception is that we are a full CRM, but we only focus on lead capture".' },
    { id: 11, type: 'textarea', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'What are the switching costs for a customer using this product? Once a customer is up and running, what makes them likely to stay (or what would make it easy for them to leave)?', guidance: 'Consider factors like data migration, user retraining, integrations with other systems, and workflow dependency.' },
    { id: 12, type: 'textarea', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'What has traditionally been the industry’s Achilles heel? What are the biggest barriers to user adoption the team has observed, and how are they addressing them?', guidance: 'Show you understand the history of your market. Are you solving a long-standing problem that others have failed to address?' },
    { id: 14, type: 'textarea', section: 'Market & Customer', tier: 'MUST ANSWER', text: 'Who is the ideal customer profile for this product, and what are the top 2-3 painful problems it solves for them? Is this solution a “must have” for those customers (addressing a mission-critical need) or more of a “nice to have”?', guidance: 'Be specific. Instead of "marketers", say "B2B SaaS content marketers at companies with 50-200 employees".' },
    { id: 15, type: 'textarea', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'How much of the problem does this solution not currently solve? Based on previous customer feedback, what are the most common implementation or adoption challenges with this solution?', guidance: 'This demonstrates self-awareness and a clear roadmap. What are the known gaps you plan to address in the future?' },
    { id: 26, type: 'textarea', section: 'Market & Customer', tier: 'MUST ANSWER', text: 'Which specific pain points or challenges does your product messaging highlight, and are these points proven to resonate with your target audience? (Are there data or test results indicating the messaging moves the needle in generating interest and conversions?)', guidance: 'Reference A/B tests on landing pages, ad copy performance, or feedback from sales calls that confirms your messaging hits the mark.' },
    { id: 27, type: 'textarea', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'How do you clarify your differentiators (technical or otherwise) in ways that buyers immediately get the unique value of the solution?', guidance: 'Use analogies or simple, direct comparisons. For example: "We are like X for Y" or "While competitors do A, we are the only ones who do B".' },
    { id: 28, type: 'textarea', section: 'Market & Customer', tier: 'SHOULD ANSWER', text: 'How do you handle potential FUD (fear, uncertainty, doubt)?', guidance: 'Address common customer fears proactively in your messaging or FAQ. For example: "Is my data safe?" or "Will this integrate with my existing tools?"' },
    { id: 29, type: 'textarea', section: 'Market & Customer', tier: 'NICE TO ANSWER', text: 'Are marketing campaigns segmented by persona (CTO, CISO, CFO, etc.) or vertical (healthcare, finance, tech)?', guidance: 'Describe how you tailor your messaging and channels to specific buyer roles or industries to increase relevance.' },
    { id: 30, type: 'checkbox', section: 'Market & Customer', tier: 'NICE TO ANSWER', text: 'Which sales channels are most effective for distributing or selling the solution?', options: ['Direct Sales', 'Channel Partners', 'Alliances', 'Marketplaces', 'Self-Serve'], guidance: 'Select all that apply. This helps define your go-to-market strategy.' },
    // Solution & Product
    { id: 7, type: 'textarea', section: 'Solution & Product', tier: 'MUST ANSWER', text: 'What unique assets or intellectual property does the solution leverage that make it hard for others to replicate?', guidance: 'This could be proprietary data, unique algorithms, patents, exclusive partnerships, or a strong brand community.' },
    { id: 8, type: 'textarea', section: 'Solution & Product', tier: 'SHOULD ANSWER', text: 'Where are the single points of failure in the architecture, and how are they mitigated through redundancy, failover or other resiliency mechanisms?', guidance: 'Think about servers, databases, or critical APIs. Explain your backup plans. For example: "Our database has a hot-standby replica in a different region".' },
    { id: 9, type: 'textarea', section: 'Solution & Product', tier: 'SHOULD ANSWER', text: 'How has the solution’s scalability been proven or tested (e.g. results from load/stress tests or real-world high-volume use), and what confidence is there that performance will hold up as usage increases?', guidance: 'Mention specific metrics if possible: "We tested up to 10,000 concurrent users with an average response time under 200ms".' },
    { id: 10, type: 'textarea', section: 'Solution & Product', tier: 'MUST ANSWER', text: 'What evidence demonstrates that the product truly delivers value to its users and has product-market fit?', guidance: 'Provide qualitative (testimonials, case studies) and quantitative (high retention rates, strong user engagement, positive NPS scores) evidence.' },
    { id: 16, type: 'textarea', section: 'Solution & Product', tier: 'SHOULD ANSWER', text: 'What major architectural trade-offs were made in designing the system (for example, choosing scalability over maintainability or vice versa) and what are the potential limitations or risks of those choices as the system grows?', guidance: 'Every system has trade-offs. An example: "We chose a microservices architecture for scalability, but it adds complexity to our deployment process".' },
    { id: 17, type: 'textarea', section: 'Solution & Product', tier: 'NICE TO ANSWER', text: 'Which parts of the tech stack or codebase carry significant technical debt, and what is the plan to address that debt before it impacts future development or stability? (How does the team balance building new features with refactoring or improving existing code?)', guidance: 'Show that you have a pragmatic approach. For instance: "We allocate 20% of each sprint to paying down tech debt in our legacy billing module".' },
    { id: 18, type: 'textarea', section: 'Solution & Product', tier: 'NICE TO ANSWER', text: 'Which third-party services or external platforms does the solution critically depend on, and what is the contingency plan if any of those dependencies become a bottleneck or fail? (For instance, reliance on a specific cloud provider, library, or AI API – what happens if it has an outage or policy change?)', guidance: 'Identify key dependencies like AWS, Stripe, or a specific API. Do you have a multi-cloud strategy or alternative providers in mind?' },
    // Security & Compliance
    { id: 19, type: 'textarea', section: 'Security & Compliance', tier: 'NICE TO ANSWER', text: 'How is sensitive data protected in transit and at rest? (What encryption standards are used, how are encryption keys managed, and what data backup/recovery measures are in place ?) Additionally, who owns the data and who can access it – do we retain full control, and can the vendor or any third party utilize our data in any way?', guidance: 'Mention specific standards like TLS 1.3 for data in transit and AES-256 for data at rest. Clarify your data ownership policy.' },
    { id: 20, type: 'textarea', section: 'Security & Compliance', tier: 'NICE TO ANSWER', text: 'What is the process for handling and disclosing security incidents or vulnerabilities? (Is there a documented incident response plan, and have they had to execute it? How and when would we be notified of a breach?)', guidance: 'Describe your incident response plan, including communication protocols. Transparency is key for building trust.' },
    { id: 21, type: 'textarea', section: 'Security & Compliance', tier: 'NICE TO ANSWER', text: 'For a cybersecurity tool, can it feed into our SIEM or identity management system? For an infrastructure product, does it plug into our cloud or Kubernetes environment without major changes?)', guidance: 'Detail your integration capabilities. Mention specific standards or platforms you support, like Splunk, Okta, or standard APIs.' },
    { id: 22, type: 'textarea', section: 'Security & Compliance', tier: 'NICE TO ANSWER', text: 'What reliability and support guarantees are provided in the SLA? (Ask about the uptime percentage commitment and response time for critical issues. Also, what has their actual uptime and outage history been over the last year?', guidance: 'Be specific about your Service Level Agreement. For example: "We offer a 99.9% uptime guarantee with a 1-hour response time for critical incidents".' },
    { id: 13, type: 'radio', section: 'Security & Compliance', tier: 'NICE TO ANSWER', text: 'What level of expertise is needed to deploy and use the solution effectively right out of the box?', options: ['Self-service for non-technical teams', 'Requires a typical engineering team', 'Requires specialized experts/consultants'], guidance: 'Explain the user experience. Do you offer a self-service setup, guided onboarding, or require professional services?' },
    // Business & Operations
    { id: 23, type: 'radio', section: 'Business & Operations', tier: 'SHOULD ANSWER', text: 'How does the pricing model align with the customer’s value and usage?', options: ['Usage-Based', 'Per-Seat', 'Tiered Subscription', 'Freemium', 'Other'], guidance: 'Select the primary model. Transparency and alignment with customer value are key.' },
    { id: 24, type: 'rating', section: 'Business & Operations', tier: 'MUST ANSWER', text: 'How strong is the team behind the solution? What are the backgrounds and domain expertise of the founders and key team members, and do they have a track record relevant to this industry or problem?', guidance: 'Rate your team\'s strength on a scale of 1 (just starting out) to 5 (world-class experts with multiple exits).' },
    { id: 25, type: 'textarea', section: 'Business & Operations', tier: 'MUST ANSWER', text: 'What key traction metrics can the company share to indicate its performance? (Ask about revenue growth rate, number of paying customers, user engagement, retention/churn rates, NPS, etc. – whatever is relevant in their context.)', guidance: 'Choose the metrics that best tell your growth story. For an early-stage startup, user engagement might be more important than revenue.' },
];

const sectionOrder = [
    'Market & Customer',
    'Solution & Product',
    'Security & Compliance',
    'Business & Operations',
];

// Sort questions by section order and then by ID
questions.sort((a, b) => {
    const sectionAIndex = sectionOrder.indexOf(a.section);
    const sectionBIndex = sectionOrder.indexOf(b.section);

    if (sectionAIndex !== sectionBIndex) {
        return sectionAIndex - sectionBIndex;
    }
    
    return a.id - b.id;
});

// =================================================================================================
// HELPER FUNCTIONS
// =================================================================================================

/**
 * Checks if a given answer is empty, now with support for structured answers.
 * @param {any} answer - The answer to check.
 * @param {number} [questionId] - The ID of the question to check.
 * @returns {boolean} True if the answer is considered empty, false otherwise.
 */
const isAnswerEmpty = (answer: any, questionId?: number): boolean => {
    if (answer === null || answer === undefined) return true;

    switch (questionId) {
        case 1: // Competitive Landscape
            if (typeof answer !== 'object') return true;
            const { alternatives, switchReason } = answer;
            const altsEmpty = !alternatives || alternatives.every((alt: any) => !alt.name?.trim() && !alt.type?.trim() && !alt.advantage?.trim());
            return altsEmpty && !switchReason?.trim();
        case 3: // Jobs to be Done
            return !Array.isArray(answer) || answer.every(item => String(item).trim() === '');
        case 4: // Competitor Scenarios
            return !Array.isArray(answer) || answer.every(item => !item.scenario?.trim());
        case 7: // Unique Assets
            if (typeof answer !== 'object') return true;
            return (answer.selected?.length ?? 0) === 0 && !answer.other?.trim();
        case 8: // Single Points of Failure
            return !Array.isArray(answer) || answer.every(item => !item.point?.trim() && !item.mitigation?.trim());
        case 10: // Product-Market Fit Evidence
            if (typeof answer !== 'object') return true;
            const { testimonials, metrics, surveys, other } = answer;
            const testimonialsEmpty = !testimonials || testimonials.every((t: any) => !t.quote?.trim() && !t.source?.trim());
            const metricsEmpty = !metrics || metrics.every((m: any) => !m.name?.trim() && !m.value?.trim());
            const surveysEmpty = !surveys || (!surveys.summary?.trim() && !surveys.nps?.trim());
            return testimonialsEmpty && metricsEmpty && surveysEmpty && !other?.trim();
        case 14: // Ideal Customer Profile
            if (typeof answer !== 'object') return true;
            const { profile, problems, need, moreInfo } = answer;
            const problemsEmpty = !problems || problems.every((p: string) => p.trim() === '');
            return !profile?.trim() && problemsEmpty && !need?.trim() && !moreInfo?.trim();
        case 17: // Technical Debt
            return !Array.isArray(answer) || answer.every(item => !item.area?.trim() && !item.plan?.trim());
        case 18: // Third-Party Dependencies
            return !Array.isArray(answer) || answer.every(item => !item.service?.trim() && !item.plan?.trim());
        case 19: // Data Security & Compliance
            if (typeof answer !== 'object') return true;
            const { encryption, accessControl, backupAndRecovery } = answer;
            const accessEmpty = !accessControl || accessControl.every((ac: any) => !ac.role?.trim() && !ac.level?.trim());
            const backupEmpty = !backupAndRecovery || backupAndRecovery.every((b: string) => !b.trim());
            return !encryption?.inTransit && !encryption?.atRest && !encryption?.other?.trim() && accessEmpty && backupEmpty;
        case 24: // Team Strength
            if (typeof answer !== 'object') return true;
            const { rating, members } = answer;
            const membersEmpty = !members || members.every((m: any) => !m.name?.trim() && !m.role?.trim() && !m.background?.trim() && !m.accomplishment?.trim());
            return rating === 0 && membersEmpty;
        case 25: // Key Traction Metrics
            return !Array.isArray(answer) || answer.every(item => (!item.metric?.trim() || !item.value?.trim()) && (!item.customMetricName?.trim() || !item.value?.trim()));
        case 28: // Handling FUD
             if (typeof answer !== 'object') return true;
             const fearsEmpty = !answer.fears || answer.fears.every((f: string) => f.trim() === '');
             return fearsEmpty;
        default:
            if (typeof answer === 'string') return answer.trim() === '';
            if (typeof answer === 'number') return answer === 0; // For ratings
            if (Array.isArray(answer)) return answer.length === 0;
            return false;
    }
};


/**
 * Formats a given answer for display or processing, now with support for structured answers.
 * @param {Answer} answerObj - The answer object.
 * @param {number} [questionId] - The ID of the question.
 * @returns {string} The formatted answer as a string.
 */
const formatAnswer = (answerObj: Answer, questionId?: number): string => {
    if (answerObj.skipped) return "(Skipped)";
    const { answer } = answerObj;
    if (answer === null || answer === undefined) return "(No answer provided)";

    switch (questionId) {
        case 1:
            const parts1 = [];
            if (answer.alternatives?.some((a: any) => a.name)) {
                parts1.push('Alternatives:\n' + answer.alternatives.filter((a: any) => a.name).map((alt: any, i: number) => 
                    `  ${i+1}. Name: ${alt.name || 'N/A'}, Type: ${alt.type || 'N/A'}, Advantage: ${alt.advantage || 'N/A'}`
                ).join('\n'));
            }
            if (answer.switchReason) parts1.push(`Top reason to switch: ${answer.switchReason}`);
            return parts1.length > 0 ? parts1.join('\n\n') : "(No answer provided)";
        case 3:
            if (Array.isArray(answer) && answer.some(j => j.trim())) {
                return 'Jobs to be done:\n- ' + answer.filter(j => j.trim()).join('\n- ');
            }
            return "(No answer provided)";
        case 4:
            if (Array.isArray(answer) && answer.some(c => c.scenario.trim())) {
                return 'Competitor Scenarios:\n' + answer.filter(c => c.scenario.trim()).map((c: any) =>
                    `- ${c.competitorName}: ${c.scenario}`
                ).join('\n');
            }
            return "(No answer provided)";
        case 7:
            const parts7: string[] = [];
            if (answer.selected?.length > 0) {
                parts7.push(`Selected Assets: ${answer.selected.join(', ')}`);
            }
            if (answer.other?.trim()) {
                parts7.push(`Other Assets: ${answer.other.trim()}`);
            }
            return parts7.length > 0 ? parts7.join('\n') : "(No answer provided)";
        case 8:
            if (Array.isArray(answer) && answer.some(item => item.point?.trim())) {
                return 'Points of Failure & Mitigations:\n' + answer
                    .filter((item: any) => item.point?.trim())
                    .map((item: any) => `- Point: ${item.point}\n  Mitigation: ${item.mitigation || 'N/A'}`)
                    .join('\n');
            }
            return "(No answer provided)";
        case 10:
            const parts10 = [];
            if (answer.testimonials?.some((t: any) => t.quote?.trim())) {
                parts10.push('Testimonials:\n' + answer.testimonials.filter((t: any) => t.quote?.trim()).map((t: any) => `- "${t.quote}" (${t.source || 'N/A'})`).join('\n'));
            }
            if (answer.metrics?.some((m: any) => m.name?.trim())) {
                parts10.push('Key Metrics:\n' + answer.metrics.filter((m: any) => m.name?.trim()).map((m: any) => `- ${m.name}: ${m.value || 'N/A'}`).join('\n'));
            }
            if (answer.surveys?.summary?.trim() || answer.surveys?.nps?.trim()) {
                let surveyStr = 'User Surveys:';
                if (answer.surveys.summary) surveyStr += `\n  Summary: ${answer.surveys.summary}`;
                if (answer.surveys.nps) surveyStr += `\n  NPS: ${answer.surveys.nps}`;
                parts10.push(surveyStr);
            }
            if (answer.other?.trim()) {
                parts10.push(`Other Evidence: ${answer.other}`);
            }
            return parts10.length > 0 ? parts10.join('\n\n') : "(No answer provided)";
        case 14:
            const parts14 = [];
            if (answer.profile) parts14.push(`Ideal Customer Profile: ${answer.profile}`);
            if (answer.problems?.some((p: string) => p.trim())) {
                parts14.push('Painful Problems:\n- ' + answer.problems.filter((p: string) => p.trim()).join('\n- '));
            }
            if (answer.need) parts14.push(`Need Level: ${answer.need}`);
            if (answer.moreInfo) parts14.push(`Additional Info: ${answer.moreInfo}`);
            return parts14.length > 0 ? parts14.join('\n\n') : "(No answer provided)";
        case 17:
             if (Array.isArray(answer) && answer.some(item => item.area?.trim())) {
                return 'Technical Debt & Mitigation:\n' + answer
                    .filter((item: any) => item.area?.trim())
                    .map((item: any) => `- Area: ${item.area}\n  Plan: ${item.plan || 'N/A'}`)
                    .join('\n');
            }
            return "(No answer provided)";
        case 18:
            if (Array.isArray(answer) && answer.some(item => item.service?.trim())) {
                return 'Third-Party Dependencies & Contingencies:\n' + answer
                    .filter((item: any) => item.service?.trim())
                    .map((item: any) => `- Service: ${item.service}\n  Plan: ${item.plan || 'N/A'}`)
                    .join('\n');
            }
            return "(No answer provided)";
        case 19:
            const parts19 = [];
            if (answer.encryption?.inTransit || answer.encryption?.atRest || answer.encryption?.other) {
                let encStr = 'Encryption: ';
                const encParts = [];
                if (answer.encryption.inTransit) encParts.push('In Transit');
                if (answer.encryption.atRest) encParts.push('At Rest');
                if (answer.encryption.other) encParts.push(answer.encryption.other);
                parts19.push(encStr + encParts.join(', '));
            }
            if (answer.accessControl?.some((a: any) => a.role?.trim())) {
                parts19.push('Data Access:\n' + answer.accessControl.filter((a: any) => a.role?.trim()).map((a: any) => `- ${a.role}: ${a.level || 'N/A'}`).join('\n'));
            }
            if (answer.backupAndRecovery?.some((b: string) => b.trim())) {
                parts19.push('Backup & Recovery:\n- ' + answer.backupAndRecovery.filter((b: string) => b.trim()).join('\n- '));
            }
            return parts19.length > 0 ? parts19.join('\n\n') : "(No answer provided)";
        case 24:
            const parts24 = [];
            if (answer.rating > 0) parts24.push(`Overall Team Strength Rating: ${answer.rating}/5`);
            if (answer.members?.some((m: any) => m.name?.trim())) {
                parts24.push('Key Team Members:\n' + answer.members.filter((m: any) => m.name?.trim()).map((m: any) => 
                    `- ${m.name} (${m.role || 'N/A'}): ${m.background || 'N/A'}. Accomplishment: ${m.accomplishment || 'N/A'}`
                ).join('\n'));
            }
            return parts24.length > 0 ? parts24.join('\n\n') : "(No answer provided)";
        case 25:
             if (Array.isArray(answer) && answer.some((item:any) => item.metric || item.customMetricName)) {
                return 'Key Traction Metrics:\n' + answer
                    .filter((item: any) => (item.metric || item.customMetricName) && item.value)
                    .map((item: any) => `- ${item.metric === 'Other' ? item.customMetricName : item.metric}: ${item.value || 'N/A'}`)
                    .join('\n');
            }
            return "(No answer provided)";
        case 28:
             if (answer.fears?.some((f: string) => f.trim())) {
                return 'Fear, Uncertainty, Doubt (FUD):\n' + answer.fears
                    .map((fear: string, index: number) => {
                        if (!fear.trim()) return '';
                        const mitigation = answer.mitigations?.[index] || 'N/A';
                        return `- Fear: ${fear}\n  Mitigation: ${mitigation}`;
                    })
                    .filter(Boolean)
                    .join('\n');
            }
            return "(No answer provided)";
        default:
            if(Array.isArray(answer)) return answer.join(', ');
            if(typeof answer === 'number') return `Rated as ${answer}/5`;
            return String(answer || "(No answer provided)");
    }
};

// =================================================================================================
// ICON COMPONENTS
// =================================================================================================

const SunIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} >
    <circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" />
  </svg>
);

const MoonIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props} >
    <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
  </svg>
);

const InfoIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <circle cx="12" cy="12" r="10" /><path d="M12 16v-4" /><path d="M12 8h.01" />
    </svg>
);

const SparkleIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" height="24" viewBox="0 -960 960 960" width="24" fill="currentColor" {...props}>
        <path d="m319-80-71-150-150-71 150-71 71-150 71 150 150 71-150 71-71 150Zm321 40L560-220l-80-40 80-40 80-180 80 180 80 40-80 40-80 180Zm-481 440-40-80-80-40 80-40 40-80 40 80 80 40-80 40-40 80Z"/>
    </svg>
);

const SendIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <line x1="22" y1="2" x2="11" y2="13"></line>
        <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
    </svg>
);

const CloseIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <line x1="18" y1="6" x2="6" y2="18"></line>
        <line x1="6" y1="6" x2="18" y2="18"></line>
    </svg>
);

const CopyIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
  </svg>
);

const EditIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
  </svg>
);

const CheckIcon = (props: React.SVGProps<SVGSVGElement>) => (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
        <polyline points="20 6 9 17 4 12"></polyline>
    </svg>
);

// =================================================================================================
// UI COMPONENTS
// =================================================================================================

/**
 * Renders the application header with the logo and theme toggle button.
 * @param {{ theme: string; toggleTheme: () => void }} props - Component props.
 * @returns {JSX.Element} The rendered header component.
 */
const Header = ({ theme, toggleTheme }: { theme: string; toggleTheme: () => void }) => (
    <header className="app-header">
        <div className="container">
            <nav className="nav">
                <div className="logo">FounderReady</div>
                <button 
                  className="btn btn-ghost"
                  onClick={toggleTheme}
                  title={theme === 'light' ? "Switch to Dark Mode" : "Switch to Light Mode"}
                  aria-label={theme === 'light' ? "Switch to Dark Mode" : "Switch to Light Mode"}
                >
                    <SunIcon style={{ display: theme === 'dark' ? 'none' : 'block' }} />
                    <MoonIcon style={{ display: theme === 'light' ? 'none' : 'block' }} />
                </button>
            </nav>
        </div>
    </header>
);

/**
 * Renders the home page with a welcome message and options to start or resume an assessment.
 * @param {{ onStart: () => void; onResume: () => void; savedProgress: any; }} props - Component props.
 * @returns {JSX.Element} The rendered home page.
 */
const HomePage = ({ onStart, onResume, savedProgress }: { onStart: () => void, onResume: () => void, savedProgress: any }) => {
    const [welcomeMessage, setWelcomeMessage] = useState("");
    const progressPercent = savedProgress ? Math.round((savedProgress.currentQuestionIndex / questions.length) * 100) : 0;

    useEffect(() => {
        const generateWelcome = async () => {
            try {
                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                const response = await ai.models.generateContent({
                    model: "gemini-2.5-flash",
                    contents: "Generate a short, encouraging, and unique welcome message (4-6 words) for a founder about to take a startup readiness assessment. Tone: confident and inspiring.",
                });
                if (response.text && response.text.length < 100 && response.text.length > 5) {
                    setWelcomeMessage(response.text.trim().replace(/"/g, ''));
                } else {
                    setWelcomeMessage("Let's build your vision.");
                }
            } catch (e) {
                console.error("Failed to generate welcome message:", e);
                setWelcomeMessage("Let's build your vision.");
            }
        };
        generateWelcome();
    }, []);

    return (
        <main className="main-content">
            <div className="container">
                <section className="hero">
                    <div className="hero-content">
                        {welcomeMessage && <p className="hero-welcome-message">{welcomeMessage}</p>}
                        <h1>From Idea to Funded.<br/>Your Co-pilot to Launch Readiness.</h1>
                        <p className="hero-subheadline">
                           Take our diagnostic to get a professional report, a polished pitch deck, and a strategic plan to secure your capital.
                        </p>
                        {savedProgress && savedProgress.currentQuestionIndex > 0 ? (
                            <button onClick={onResume} className="btn btn-primary">
                                Resume Assessment ({progressPercent}% Complete)
                            </button>
                        ) : (
                            <button onClick={onStart} className="btn btn-primary">
                                Launch My Assessment
                            </button>
                        )}
                    </div>
                </section>
            </div>
        </main>
    );
};

/**
 * Renders a transition screen between assessment sections.
 * @param {{ sectionName: string; onContinue: () => void; }} props - Component props.
 * @returns {JSX.Element} The rendered section transition page.
 */
const SectionTransitionPage = ({ sectionName, onContinue }: { sectionName: string; onContinue: () => void }) => (
    <div className="centered-container">
        <div className="section-transition-card">
            <p className="section-title">Up Next</p>
            <h2>{sectionName}</h2>
            <p>This section focuses on questions about your product, market, and business operations.</p>
            <button onClick={onContinue} className="btn btn-primary">
                Continue
            </button>
        </div>
    </div>
);

/**
 * Renders a completion screen after the assessment is finished.
 * @param {{ onContinue: () => void; }} props - Component props.
 * @returns {JSX.Element} The rendered completion page.
 */
const CompletionPage = ({ onContinue }: { onContinue: () => void }) => (
    <main className="main-content">
        <div className="centered-container completion-container">
            <div className="completion-card">
                <div className="completion-animation">🎉</div>
                <h2>Assessment Complete! You're All Set.</h2>
                <p>We're analyzing your results to generate your personalized report.</p>
                <button onClick={onContinue} className="btn btn-primary">
                    See My Results
                </button>
            </div>
        </div>
    </main>
);

/**
 * Renders breadcrumbs for navigating assessment sections.
 * @param {{ sections: string[]; currentSectionIndex: number; }} props - Component props.
 * @returns {JSX.Element} The rendered breadcrumbs component.
 */
const Breadcrumbs = ({ sections, currentSectionIndex }: { sections: string[], currentSectionIndex: number }) => (
    <div className="breadcrumbs">
        {sections.map((section, index) => (
            <div key={section} className={`breadcrumb-item ${index < currentSectionIndex ? 'is-complete' : ''} ${index === currentSectionIndex ? 'is-active' : ''}`}>
                {section}
            </div>
        ))}
    </div>
);

/**
 * Renders the main assessment page, handling question display, user input, and navigation.
 * @param {{ onComplete: (answers: Answers) => void; questions: Question[]; }} props - Component props.
 * @returns {JSX.Element} The rendered assessment page.
 */
const AssessmentPage = ({ onComplete, questions: assessmentQuestions }: { onComplete: (answers: Answers) => void; questions: Question[] }) => {
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [answers, setAnswers] = useState<Answers>({});
    const [currentAnswer, setCurrentAnswer] = useState<any>('');
    const [showSectionTransition, setShowSectionTransition] = useState(true);
    const [runningScore, setRunningScore] = useState(0);
    const [showGuidance, setShowGuidance] = useState(false);
    const [error, setError] = useState('');

    const currentQuestion = useMemo(() => assessmentQuestions[currentQuestionIndex], [currentQuestionIndex, assessmentQuestions]);

    const getInitialAnswer = useCallback((question: Question, savedAnswer?: Answer) => {
        if (savedAnswer) return savedAnswer.answer;
        
        switch (question.id) {
            case 1:
                return {
                    alternatives: [ { name: '', type: '', advantage: '' }, { name: '', type: '', advantage: '' }, { name: '', type: '', advantage: '' } ],
                    switchReason: ''
                };
            case 3:
                return ['', '', ''];
            case 4:
                return [];
            case 7:
                return { selected: [], other: '' };
            case 8:
                return [{ point: '', mitigation: '' }];
            case 10: // Product-Market Fit Evidence
                return {
                    testimonials: [{ quote: '', source: '' }],
                    metrics: [{ name: '', value: '' }],
                    surveys: { summary: '', nps: '' },
                    other: ''
                };
            case 14:
                return {
                    profile: '',
                    problems: ['', '', ''],
                    need: '',
                    moreInfo: ''
                };
            case 17: // Technical Debt
                return [{ area: '', plan: '' }];
            case 18: // Third-Party Dependencies
                return [{ service: '', plan: '' }];
            case 19: // Data Security
                return {
                    encryption: { inTransit: false, atRest: false, other: '' },
                    accessControl: [{ role: '', level: '' }],
                    backupAndRecovery: ['']
                };
            case 24: // Team Strength
                return {
                    rating: 0,
                    members: [{ name: '', role: '', background: '', accomplishment: '' }]
                };
            case 25: // Key Traction Metrics
                return [{ metric: '', value: '', customMetricName: '' }];
            case 28:
                return {
                    fears: ['', '', ''],
                    mitigations: ['', '', '']
                };
            default:
                if (question.type === 'checkbox') return [];
                if (question.type === 'rating') return 0;
                return '';
        }
    }, []);
    
    // Effect to load saved progress from localStorage.
    useEffect(() => {
        try {
            const savedProgress = localStorage.getItem('assessmentProgress');
            if (savedProgress) {
                const { answers: savedAnswers, currentQuestionIndex: savedIndex } = JSON.parse(savedProgress);
                if (savedAnswers && typeof savedIndex === 'number' && savedIndex >= 0 && savedIndex < assessmentQuestions.length) {
                    setAnswers(savedAnswers);
                    setCurrentQuestionIndex(savedIndex);
                    const currentQ = assessmentQuestions[savedIndex];
                    setCurrentAnswer(getInitialAnswer(currentQ, savedAnswers[currentQ.id]));
                }
            } else {
                setCurrentAnswer(getInitialAnswer(assessmentQuestions[0]));
            }
        } catch (error) {
            console.error("Failed to load or parse assessment progress:", error);
            localStorage.removeItem('assessmentProgress');
            setAnswers({});
            setCurrentQuestionIndex(0);
            setCurrentAnswer(getInitialAnswer(assessmentQuestions[0]));
        }
    }, [assessmentQuestions, getInitialAnswer]);

    // Effect to save progress to localStorage.
    useEffect(() => {
        if (Object.keys(answers).length > 0 || currentQuestionIndex > 0) {
            localStorage.setItem('assessmentProgress', JSON.stringify({ answers, currentQuestionIndex }));
        }
    }, [answers, currentQuestionIndex]);
    
    const sections = useMemo(() => sectionOrder, []);
    const progress = useMemo(() => ((currentQuestionIndex) / assessmentQuestions.length) * 100, [currentQuestionIndex, assessmentQuestions]);
    
    const isNewSection = useMemo(() => {
        if (currentQuestionIndex === 0) return true;
        const prevQuestion = assessmentQuestions[currentQuestionIndex - 1];
        return prevQuestion.section !== currentQuestion.section;
    }, [currentQuestionIndex, currentQuestion.section, assessmentQuestions]);

    const calculateScore = useCallback((currentAnswers: Answers) => {
        return Object.entries(currentAnswers).reduce((total, [qId, answer]) => {
            const question = assessmentQuestions.find(q => q.id === Number(qId));
            if (question && !answer.skipped && !isAnswerEmpty(answer.answer, question.id)) {
                return total + TIER_POINTS[question.tier];
            }
            return total;
        }, 0);
    }, [assessmentQuestions]);
    
    useEffect(() => {
        setRunningScore(calculateScore(answers));
    }, [answers, calculateScore]);

    useEffect(() => {
        if (isNewSection && currentQuestionIndex > 0) {
            setShowSectionTransition(true);
        }
        setShowGuidance(false);
        setError('');
    }, [isNewSection, currentQuestionIndex]);

    // Effect to sync Q4 answer structure with Q1 competitors
    const q1Competitors = useMemo(() => {
        const q1Answer = answers[1]?.answer;
        if (q1Answer && Array.isArray(q1Answer.alternatives)) {
            return q1Answer.alternatives.map((a: any) => a.name).filter(Boolean);
        }
        return [];
    }, [answers]);

    useEffect(() => {
        if (currentQuestion.id === 4) {
            const existingScenarios = Array.isArray(currentAnswer) ? currentAnswer : [];
            const newScenarios = q1Competitors.map((name: string) => {
                const existing = existingScenarios.find(s => s.competitorName === name);
                return { competitorName: name, scenario: existing?.scenario || '' };
            });

            if (JSON.stringify(newScenarios) !== JSON.stringify(currentAnswer)) {
                setCurrentAnswer(newScenarios);
            }
        }
    }, [currentQuestion.id, q1Competitors, currentAnswer]);
    
    const updateStateAndMove = useCallback((newAnswers: Answers, nextIndex: number) => {
        setAnswers(newAnswers);
        
        if (nextIndex < assessmentQuestions.length) {
            setCurrentQuestionIndex(nextIndex);
            const nextQ = assessmentQuestions[nextIndex];
            setCurrentAnswer(getInitialAnswer(nextQ, newAnswers[nextQ.id]));
        } else {
            onComplete(newAnswers);
        }
    }, [assessmentQuestions, onComplete, getInitialAnswer]);

    const handleNext = useCallback(() => {
        setError('');
        const isSkipping = isAnswerEmpty(currentAnswer, currentQuestion.id);
        const newAnswers = { ...answers, [currentQuestion.id]: { answer: currentAnswer, skipped: isSkipping } };
        updateStateAndMove(newAnswers, currentQuestionIndex + 1);
    }, [answers, currentAnswer, currentQuestion, currentQuestionIndex, updateStateAndMove]);
    
    const handleSkip = useCallback(() => {
        const initialAnswer = getInitialAnswer(currentQuestion);
        const newAnswers = { ...answers, [currentQuestion.id]: { answer: initialAnswer, skipped: true } };
        updateStateAndMove(newAnswers, currentQuestionIndex + 1);
    }, [answers, currentQuestion, currentQuestionIndex, updateStateAndMove, getInitialAnswer]);
    
    const handleBack = useCallback(() => {
        if (currentQuestionIndex > 0) {
            const newAnswers = { ...answers, [currentQuestion.id]: { answer: currentAnswer, skipped: isAnswerEmpty(currentAnswer, currentQuestion.id) } };
            setAnswers(newAnswers);
            const prevIndex = currentQuestionIndex - 1;
            const prevQ = assessmentQuestions[prevIndex];
            setCurrentQuestionIndex(prevIndex);
            setCurrentAnswer(getInitialAnswer(prevQ, newAnswers[prevQ.id]));
        }
    }, [answers, currentAnswer, currentQuestion, currentQuestionIndex, assessmentQuestions, getInitialAnswer]);

    const renderInput = () => {
        // --- Special Structured Inputs ---
        if (currentQuestion.id === 1) { // Competitive Landscape
            const handleAltChange = (index: number, field: string, value: string) => {
                const newAlts = [...currentAnswer.alternatives];
                newAlts[index] = { ...newAlts[index], [field]: value };
                setCurrentAnswer({ ...currentAnswer, alternatives: newAlts });
            };
            return (
                <div className="structured-input-container">
                    {currentAnswer.alternatives.map((alt: any, index: number) => (
                        <details key={index} className="collapsible-section" open>
                            <summary>Alternative #{index + 1}</summary>
                            <div className="collapsible-content">
                                <div className="structured-input-group">
                                    <label className="structured-input-label">Name of the Alternative</label>
                                    <input type="text" className="text-input-short" value={alt.name} onChange={e => handleAltChange(index, 'name', e.target.value)} />
                                </div>
                                <div className="structured-input-group">
                                    <label className="structured-input-label">Type</label>
                                    <select className="structured-input-select" value={alt.type} onChange={e => handleAltChange(index, 'type', e.target.value)}>
                                        <option value="">Select type...</option>
                                        <option value="Direct Competitor">Direct Competitor</option>
                                        <option value="Indirect Solution">Indirect Solution</option>
                                        <option value="Status Quo">Status Quo</option>
                                    </select>
                                </div>
                                <div className="structured-input-group">
                                    <label className="structured-input-label">Primary Advantage over Your Solution</label>
                                    <textarea className="answer-input" rows={3} value={alt.advantage} onChange={e => handleAltChange(index, 'advantage', e.target.value)} />
                                </div>
                            </div>
                        </details>
                    ))}
                    <div className="structured-input-group">
                        <label className="structured-input-label">Top reason a potential customer might switch</label>
                        <textarea className="answer-input" rows={3} value={currentAnswer.switchReason} onChange={e => setCurrentAnswer({...currentAnswer, switchReason: e.target.value})} />
                    </div>
                </div>
            );
        }
        if (currentQuestion.id === 3) { // Jobs to be Done
            const jobs = Array.isArray(currentAnswer) ? currentAnswer : [];
            const handleJobChange = (index: number, value: string) => {
                const newJobs = [...jobs];
                newJobs[index] = value;
                setCurrentAnswer(newJobs);
            };
            const addJob = () => setCurrentAnswer([...jobs, '']);
            const removeJob = (index: number) => setCurrentAnswer(jobs.filter((_, i) => i !== index));

            return (
                <div className="structured-input-container">
                    {jobs.map((job, index) => (
                        <div key={index} className="dynamic-list-item">
                            <input type="text" className="text-input-short" value={job} onChange={e => handleJobChange(index, e.target.value)} placeholder="e.g., Manage project finances efficiently" />
                             {jobs.length > 1 && <button onClick={() => removeJob(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                        </div>
                    ))}
                    <button onClick={addJob} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Another Job</button>
                </div>
            );
        }
        if (currentQuestion.id === 4) { // Competitor Scenarios
            const scenarios = Array.isArray(currentAnswer) ? currentAnswer : [];
            const handleScenarioChange = (index: number, value: string) => {
                const newScenarios = [...scenarios];
                newScenarios[index] = { ...newScenarios[index], scenario: value };
                setCurrentAnswer(newScenarios);
            };

            if (scenarios.length === 0) {
                return <p>Please define your alternatives in the first question to populate this section.</p>;
            }

            return (
                <div className="structured-input-container">
                    {scenarios.map((item, index) => (
                         <div key={index} className="competitor-scenario-grid">
                            <div className="competitor-name-label">{item.competitorName}</div>
                            <textarea className="answer-input" rows={3} placeholder={`Scenario where ${item.competitorName} is a better fit...`} value={item.scenario} onChange={e => handleScenarioChange(index, e.target.value)} />
                        </div>
                    ))}
                </div>
            );
        }
         if (currentQuestion.id === 7) { // Unique Assets & IP
            const assetOptions = ['Proprietary Technology', 'Unique Data', 'Network Effects', 'Brand', 'Patents', 'Unique Partnerships'];
            const handleCheckboxChange = (option: string) => {
                const currentSelected = new Set(currentAnswer.selected || []);
                if (currentSelected.has(option)) {
                    currentSelected.delete(option);
                } else {
                    currentSelected.add(option);
                }
                setCurrentAnswer({ ...currentAnswer, selected: Array.from(currentSelected) });
            };
            const showOther = currentAnswer.selected?.includes('Other');

            return (
                <div className="structured-input-container">
                    <div className="choice-group">
                        {[...assetOptions, 'Other'].map(opt => (
                            <label key={opt} className="choice-label">
                                <input
                                    type="checkbox"
                                    value={opt}
                                    checked={currentAnswer.selected?.includes(opt) ?? false}
                                    onChange={() => handleCheckboxChange(opt)}
                                />
                                <span className="choice-custom-checkbox"></span>
                                {opt === 'Other' ? 'Other (Please Specify)' : opt}
                            </label>
                        ))}
                    </div>
                    {showOther && (
                        <div className="structured-input-group" style={{marginTop: 'var(--space-unit)'}}>
                            <textarea
                                className="answer-input"
                                rows={2}
                                placeholder="Describe your other unique assets..."
                                value={currentAnswer.other || ''}
                                onChange={e => setCurrentAnswer({ ...currentAnswer, other: e.target.value })}
                            />
                        </div>
                    )}
                </div>
            );
        }
        if (currentQuestion.id === 8) { // Single Points of Failure
            const points = Array.isArray(currentAnswer) ? currentAnswer : [];
            const handlePointChange = (index: number, field: 'point' | 'mitigation', value: string) => {
                const newPoints = [...points];
                newPoints[index] = { ...newPoints[index], [field]: value };
                setCurrentAnswer(newPoints);
            };
            const addPoint = () => setCurrentAnswer([...points, { point: '', mitigation: '' }]);
            const removePoint = (index: number) => setCurrentAnswer(points.filter((_, i) => i !== index));
            
            return (
                <div className="structured-input-container">
                    {points.map((item, index) => (
                        <div key={index} className="failure-point-row">
                            <input
                                type="text"
                                className="text-input-short"
                                value={item.point}
                                onChange={e => handlePointChange(index, 'point', e.target.value)}
                                placeholder={`Point of Failure #${index + 1}`}
                            />
                            <textarea
                                className="answer-input"
                                rows={2}
                                value={item.mitigation}
                                onChange={e => handlePointChange(index, 'mitigation', e.target.value)}
                                placeholder="Mitigation Strategy..."
                            />
                            {points.length > 1 && <button onClick={() => removePoint(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                        </div>
                    ))}
                    <button onClick={addPoint} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Point of Failure</button>
                </div>
            );
        }
        if (currentQuestion.id === 10) { // Product-Market Fit Evidence
            const { testimonials = [], metrics = [], surveys = {}, other = '' } = currentAnswer || {};

            const handleDynamicListChange = (listName: 'testimonials' | 'metrics', index: number, field: string, value: string) => {
                const list = [...(currentAnswer[listName] || [])];
                list[index] = { ...list[index], [field]: value };
                setCurrentAnswer({ ...currentAnswer, [listName]: list });
            };

            const addToList = (listName: 'testimonials' | 'metrics') => {
                const list = [...(currentAnswer[listName] || [])];
                const newItem = listName === 'testimonials' ? { quote: '', source: '' } : { name: '', value: '' };
                setCurrentAnswer({ ...currentAnswer, [listName]: [...list, newItem] });
            };
            
            const removeFromList = (listName: 'testimonials' | 'metrics', index: number) => {
                const list = (currentAnswer[listName] || []).filter((_: any, i: number) => i !== index);
                setCurrentAnswer({ ...currentAnswer, [listName]: list });
            };

            return (
                <div className="structured-input-container">
                    <details className="collapsible-section" open>
                        <summary>Customer Testimonials</summary>
                        <div className="collapsible-content">
                            {testimonials.map((t: any, index: number) => (
                                <div key={index} className="dynamic-list-item-stacked">
                                    <div className="dynamic-list-item-inputs">
                                        <textarea className="answer-input" rows={2} placeholder={`Testimonial #${index+1}`} value={t.quote} onChange={e => handleDynamicListChange('testimonials', index, 'quote', e.target.value)} />
                                        <input type="text" className="text-input-short" placeholder="Source (e.g., John D., CEO at Acme)" value={t.source} onChange={e => handleDynamicListChange('testimonials', index, 'source', e.target.value)} />
                                    </div>
                                    {testimonials.length > 1 && <button onClick={() => removeFromList('testimonials', index)} className="btn btn-secondary btn-remove-item" aria-label="Remove testimonial">&times;</button>}
                                </div>
                            ))}
                            <button onClick={() => addToList('testimonials')} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Testimonial</button>
                        </div>
                    </details>

                    <details className="collapsible-section" open>
                        <summary>Key Metrics</summary>
                         <div className="collapsible-content">
                            {metrics.map((m: any, index: number) => (
                                <div key={index} className="dynamic-list-item">
                                    <input type="text" className="text-input-short" placeholder="Metric (e.g., LTV, Churn)" value={m.name} onChange={e => handleDynamicListChange('metrics', index, 'name', e.target.value)} />
                                    <input type="text" className="text-input-short" placeholder="Value (e.g., $5,000, 2%)" value={m.value} onChange={e => handleDynamicListChange('metrics', index, 'value', e.target.value)} />
                                    {metrics.length > 1 && <button onClick={() => removeFromList('metrics', index)} className="btn btn-secondary btn-remove-item" aria-label="Remove metric">&times;</button>}
                                </div>
                            ))}
                            <button onClick={() => addToList('metrics')} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Metric</button>
                        </div>
                    </details>
                    
                    <details className="collapsible-section" open>
                        <summary>User Surveys</summary>
                         <div className="collapsible-content">
                            <div className="structured-input-group">
                                <label className="structured-input-label">Feedback Summary</label>
                                <textarea className="answer-input" rows={3} value={surveys.summary || ''} onChange={e => setCurrentAnswer({ ...currentAnswer, surveys: { ...surveys, summary: e.target.value }})} />
                            </div>
                             <div className="structured-input-group">
                                <label className="structured-input-label">Net Promoter Score (NPS)</label>
                                <input type="text" className="text-input-short" placeholder="e.g., 55" value={surveys.nps || ''} onChange={e => setCurrentAnswer({ ...currentAnswer, surveys: { ...surveys, nps: e.target.value }})} />
                            </div>
                        </div>
                    </details>

                     <div className="structured-input-group">
                        <label className="structured-input-label">Other Evidence (Optional)</label>
                        <textarea className="answer-input" rows={3} placeholder="Add any other proof points like case studies, press mentions, etc." value={other} onChange={e => setCurrentAnswer({ ...currentAnswer, other: e.target.value })} />
                    </div>
                </div>
            );
        }
        if (currentQuestion.id === 14) { // Ideal Customer Profile
            const problems = Array.isArray(currentAnswer.problems) ? currentAnswer.problems : [];
            const handleProblemChange = (index: number, value: string) => {
                const newProblems = [...problems];
                newProblems[index] = value;
                setCurrentAnswer({...currentAnswer, problems: newProblems});
            };
            const addProblem = () => setCurrentAnswer({...currentAnswer, problems: [...problems, '']});
            const removeProblem = (index: number) => setCurrentAnswer({...currentAnswer, problems: problems.filter((_, i) => i !== index)});


            return (
                 <div className="structured-input-container">
                    <div className="structured-input-group">
                        <label className="structured-input-label">Ideal Customer Profile</label>
                        <input type="text" className="text-input-short" placeholder="e.g., B2B SaaS content marketers" value={currentAnswer.profile || ''} onChange={e => setCurrentAnswer({...currentAnswer, profile: e.target.value})} />
                    </div>
                     <div className="structured-input-group">
                        <label className="structured-input-label">Top Painful Problems</label>
                        {problems.map((problem, index) => (
                            <div key={index} className="dynamic-list-item">
                                 <input type="text" className="text-input-short" value={problem} onChange={e => handleProblemChange(index, e.target.value)} placeholder={`Problem #${index + 1}`} />
                                 {problems.length > 1 && <button onClick={() => removeProblem(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                            </div>
                        ))}
                        <button onClick={addProblem} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Problem</button>
                    </div>
                    <div className="structured-input-group">
                        <label className="structured-input-label">Is this solution a "must have" or "nice to have"?</label>
                         <div className="choice-group">
                            {['Must Have', 'Nice to Have', "Don't Know"].map(opt => (
                                <label key={opt} className="choice-label">
                                    <input type="radio" name="need-level" value={opt} checked={currentAnswer.need === opt} onChange={() => setCurrentAnswer({...currentAnswer, need: opt})} />
                                    <span className="choice-custom-radio"></span>
                                    {opt}
                                </label>
                            ))}
                        </div>
                    </div>
                     <div className="structured-input-group">
                        <label className="structured-input-label">Tell us more... (Optional)</label>
                        <textarea className="answer-input" rows={3} value={currentAnswer.moreInfo || ''} onChange={e => setCurrentAnswer({...currentAnswer, moreInfo: e.target.value})} />
                    </div>
                </div>
            );
        }
        if (currentQuestion.id === 17) { // Technical Debt
            const items = Array.isArray(currentAnswer) ? currentAnswer : [];
            const handleItemChange = (index: number, field: 'area' | 'plan', value: string) => {
                const newItems = [...items];
                newItems[index] = { ...newItems[index], [field]: value };
                setCurrentAnswer(newItems);
            };
            const addItem = () => setCurrentAnswer([...items, { area: '', plan: '' }]);
            const removeItem = (index: number) => setCurrentAnswer(items.filter((_, i) => i !== index));
            
            return (
                <div className="structured-input-container">
                    {items.map((item, index) => (
                        <div key={index} className="failure-point-row">
                            <input
                                type="text"
                                className="text-input-short"
                                value={item.area}
                                onChange={e => handleItemChange(index, 'area', e.target.value)}
                                placeholder={`Area of Debt #${index + 1}`}
                            />
                            <textarea
                                className="answer-input"
                                rows={2}
                                value={item.plan}
                                onChange={e => handleItemChange(index, 'plan', e.target.value)}
                                placeholder="Mitigation Plan..."
                            />
                            {items.length > 1 && <button onClick={() => removeItem(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                        </div>
                    ))}
                    <button onClick={addItem} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Area of Debt</button>
                </div>
            );
        }
        if (currentQuestion.id === 18) { // Third-Party Dependencies
            const items = Array.isArray(currentAnswer) ? currentAnswer : [];
            const handleItemChange = (index: number, field: 'service' | 'plan', value: string) => {
                const newItems = [...items];
                newItems[index] = { ...newItems[index], [field]: value };
                setCurrentAnswer(newItems);
            };
            const addItem = () => setCurrentAnswer([...items, { service: '', plan: '' }]);
            const removeItem = (index: number) => setCurrentAnswer(items.filter((_, i) => i !== index));
            
            return (
                <div className="structured-input-container">
                    {items.map((item, index) => (
                        <div key={index} className="failure-point-row">
                            <input
                                type="text"
                                className="text-input-short"
                                value={item.service}
                                onChange={e => handleItemChange(index, 'service', e.target.value)}
                                placeholder={`Dependency #${index + 1}`}
                            />
                            <textarea
                                className="answer-input"
                                rows={2}
                                value={item.plan}
                                onChange={e => handleItemChange(index, 'plan', e.target.value)}
                                placeholder="e.g., Failover to a secondary provider and monitor uptime."
                            />
                            {items.length > 1 && <button onClick={() => removeItem(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                        </div>
                    ))}
                    <button onClick={addItem} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Dependency</button>
                </div>
            );
        }
        if (currentQuestion.id === 19) { // Data Security
            const { encryption, accessControl, backupAndRecovery } = currentAnswer;

            const handleAccessChange = (index: number, field: 'role' | 'level', value: string) => {
                const newAccess = [...accessControl];
                newAccess[index] = { ...newAccess[index], [field]: value };
                setCurrentAnswer({ ...currentAnswer, accessControl: newAccess });
            };
            const addAccess = () => setCurrentAnswer({ ...currentAnswer, accessControl: [...accessControl, { role: '', level: '' }]});
            const removeAccess = (index: number) => setCurrentAnswer({ ...currentAnswer, accessControl: accessControl.filter((_: any, i: number) => i !== index) });
            
            const handleBackupChange = (index: number, value: string) => {
                const newBackup = [...backupAndRecovery];
                newBackup[index] = value;
                setCurrentAnswer({ ...currentAnswer, backupAndRecovery: newBackup });
            };
            const addBackup = () => setCurrentAnswer({ ...currentAnswer, backupAndRecovery: [...backupAndRecovery, '']});
            const removeBackup = (index: number) => setCurrentAnswer({ ...currentAnswer, backupAndRecovery: backupAndRecovery.filter((_: any, i: number) => i !== index) });

            return (
                <div className="structured-input-container">
                    <details className="collapsible-section" open>
                        <summary>Encryption</summary>
                        <div className="collapsible-content">
                            <div className="choice-group">
                                <label className="choice-label">
                                    <input type="checkbox" checked={encryption.inTransit} onChange={e => setCurrentAnswer({ ...currentAnswer, encryption: { ...encryption, inTransit: e.target.checked }})} />
                                    <span className="choice-custom-checkbox"></span> In Transit (e.g., TLS 1.3)
                                </label>
                                <label className="choice-label">
                                    <input type="checkbox" checked={encryption.atRest} onChange={e => setCurrentAnswer({ ...currentAnswer, encryption: { ...encryption, atRest: e.target.checked }})} />
                                    <span className="choice-custom-checkbox"></span> At Rest (e.g., AES-256)
                                </label>
                            </div>
                            <input type="text" className="text-input-short" placeholder="Other encryption standards or key management details..." value={encryption.other} onChange={e => setCurrentAnswer({ ...currentAnswer, encryption: { ...encryption, other: e.target.value }})} />
                        </div>
                    </details>

                    <details className="collapsible-section" open>
                        <summary>Data Ownership & Access</summary>
                        <div className="collapsible-content">
                            {accessControl.map((item: any, index: number) => (
                                <div key={index} className="failure-point-row">
                                    <input type="text" className="text-input-short" placeholder={`Role/Title #${index + 1}`} value={item.role} onChange={e => handleAccessChange(index, 'role', e.target.value)} />
                                    <textarea className="answer-input" rows={2} placeholder="Access Level & Data Usage Policy..." value={item.level} onChange={e => handleAccessChange(index, 'level', e.target.value)} />
                                    {accessControl.length > 1 && <button onClick={() => removeAccess(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                                </div>
                            ))}
                            <button onClick={addAccess} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Access Rule</button>
                        </div>
                    </details>

                    <details className="collapsible-section" open>
                        <summary>Backup & Recovery</summary>
                        <div className="collapsible-content">
                            {backupAndRecovery.map((item: string, index: number) => (
                                <div key={index} className="dynamic-list-item">
                                    <input type="text" className="text-input-short" placeholder={`Backup Measure #${index+1}`} value={item} onChange={e => handleBackupChange(index, e.target.value)} />
                                    {backupAndRecovery.length > 1 && <button onClick={() => removeBackup(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove item">&times;</button>}
                                </div>
                            ))}
                             <button onClick={addBackup} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Measure</button>
                        </div>
                    </details>
                </div>
            );
        }
        if (currentQuestion.id === 24) { // Team Strength
            const { rating, members } = currentAnswer;
            
            const handleMemberChange = (index: number, field: string, value: string) => {
                const newMembers = [...members];
                newMembers[index] = { ...newMembers[index], [field]: value };
                setCurrentAnswer({ ...currentAnswer, members: newMembers });
            };
            const addMember = () => setCurrentAnswer({ ...currentAnswer, members: [...members, { name: '', role: '', background: '', accomplishment: '' }] });
            const removeMember = (index: number) => setCurrentAnswer({ ...currentAnswer, members: members.filter((_: any, i: number) => i !== index) });

            return (
                 <div className="structured-input-container">
                    <div className="structured-input-group">
                        <label className="structured-input-label">Overall Team Strength</label>
                         <div className="rating-scale">
                            {[1, 2, 3, 4, 5].map(val => (
                                <div key={val} className={`rating-item ${rating === val ? 'is-selected' : ''}`} onClick={() => setCurrentAnswer({ ...currentAnswer, rating: val })}>
                                    {val}
                                </div>
                            ))}
                        </div>
                    </div>
                     <details className="collapsible-section" open>
                        <summary>Key Team Members</summary>
                        <div className="collapsible-content">
                            {members.map((member: any, index: number) => (
                                <div key={index} className="dynamic-list-item-stacked">
                                    <div className="dynamic-list-item-inputs">
                                        <div style={{display: 'flex', gap: 'var(--space-unit)'}}>
                                            <input type="text" className="text-input-short" placeholder="Name" value={member.name} onChange={e => handleMemberChange(index, 'name', e.target.value)} />
                                            <input type="text" className="text-input-short" placeholder="Role" value={member.role} onChange={e => handleMemberChange(index, 'role', e.target.value)} />
                                        </div>
                                        <textarea className="answer-input" rows={2} placeholder="Background / Expertise" value={member.background} onChange={e => handleMemberChange(index, 'background', e.target.value)} />
                                        <input type="text" className="text-input-short" placeholder="e.g., 'Led a team to a successful exit...'" value={member.accomplishment} onChange={e => handleMemberChange(index, 'accomplishment', e.target.value)} />
                                    </div>
                                    {members.length > 1 && <button onClick={() => removeMember(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove member">&times;</button>}
                                </div>
                            ))}
                             <button onClick={addMember} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Team Member</button>
                        </div>
                    </details>
                </div>
            )
        }
        if (currentQuestion.id === 25) { // Key Traction Metrics
            const metrics = Array.isArray(currentAnswer) ? currentAnswer : [];
            const metricOptions = ['Revenue', 'MRR', 'Number of Users', 'NPS', 'Churn Rate', 'Other'];
            
            const handleMetricChange = (index: number, field: string, value: string) => {
                const newMetrics = [...metrics];
                newMetrics[index] = { ...newMetrics[index], [field]: value };
                setCurrentAnswer(newMetrics);
            };
            const addMetric = () => setCurrentAnswer([...metrics, { metric: '', value: '', customMetricName: '' }]);
            const removeMetric = (index: number) => setCurrentAnswer(metrics.filter((_, i) => i !== index));

            return (
                <div className="structured-input-container">
                    {metrics.map((item, index) => (
                        <div key={index} className="dynamic-list-item">
                            <select className="structured-input-select" style={{flex: 1}} value={item.metric} onChange={e => handleMetricChange(index, 'metric', e.target.value)}>
                                <option value="">Select metric...</option>
                                {metricOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                            </select>
                            {item.metric === 'Other' && (
                                <input type="text" className="text-input-short" style={{flex: 1}} placeholder="Custom Metric Name" value={item.customMetricName} onChange={e => handleMetricChange(index, 'customMetricName', e.target.value)} />
                            )}
                            <input type="text" className="text-input-short" style={{flex: 1}} placeholder="Value" value={item.value} onChange={e => handleMetricChange(index, 'value', e.target.value)} />
                            {metrics.length > 1 && <button onClick={() => removeMetric(index)} className="btn btn-secondary btn-remove-item" aria-label="Remove metric">&times;</button>}
                        </div>
                    ))}
                    <button onClick={addMetric} className="btn btn-secondary" style={{alignSelf: 'flex-start'}}>Add Another Metric</button>
                </div>
            )
        }
        if (currentQuestion.id === 28) { // Handling FUD
            const { fears, mitigations } = currentAnswer || { fears: [], mitigations: [] };
            const handleFearChange = (index: number, value: string) => {
                const newFears = [...fears];
                newFears[index] = value;
                setCurrentAnswer({ ...currentAnswer, fears: newFears });
            };
            const handleMitigationChange = (index: number, value: string) => {
                const newMitigations = [...mitigations];
                newMitigations[index] = value;
                setCurrentAnswer({ ...currentAnswer, mitigations: newMitigations });
            };

            return (
                <div className="structured-input-container">
                    <div className="structured-input-group">
                        <label className="structured-input-label">What are the top 3 fears your customers have?</label>
                        {fears.map((fear: string, index: number) => (
                            <input
                                key={index}
                                type="text"
                                className="text-input-short"
                                value={fear}
                                onChange={e => handleFearChange(index, e.target.value)}
                                placeholder={`Fear #${index + 1}`}
                            />
                        ))}
                    </div>
                    {fears.some((f: string) => f.trim()) && (
                         <div className="structured-input-group">
                             <label className="structured-input-label">How do you mitigate these fears?</label>
                             {fears.map((fear: string, index: number) => fear.trim() && (
                                 <div key={index} className="fud-pair-group">
                                     <label className="structured-input-label-sub">{fear}</label>
                                     <textarea
                                         className="answer-input"
                                         rows={2}
                                         value={mitigations[index]}
                                         onChange={e => handleMitigationChange(index, e.target.value)}
                                         placeholder={`Mitigation strategy for "${fear}"...`}
                                     />
                                 </div>
                             ))}
                         </div>
                    )}
                </div>
            );
        }


        // --- Standard Inputs ---
        switch(currentQuestion.type) {
            case 'text':
                return <input type="text" className="text-input-short" value={currentAnswer as string} onChange={e => setCurrentAnswer(e.target.value)} placeholder="Your answer here..."/>
            case 'rating':
                return (
                    <div className="rating-scale">
                        {[1, 2, 3, 4, 5].map(val => (
                            <div key={val} className={`rating-item ${currentAnswer === val ? 'is-selected' : ''}`} onClick={() => setCurrentAnswer(val)}>
                                {val}
                            </div>
                        ))}
                    </div>
                );
            case 'radio':
                return (
                     <div className="choice-group">
                        {currentQuestion.options?.map(opt => (
                            <label key={String(opt)} className="choice-label">
                                <input type="radio" name={`q_${currentQuestion.id}`} value={String(opt)} checked={currentAnswer === opt} onChange={() => setCurrentAnswer(opt)} />
                                <span className="choice-custom-radio"></span>
                                {String(opt)}
                            </label>
                        ))}
                    </div>
                );
            case 'checkbox':
                 return (
                     <div className="choice-group">
                        {currentQuestion.options?.map(opt => (
                            <label key={String(opt)} className="choice-label">
                                <input
                                    type="checkbox"
                                    value={String(opt)}
                                    checked={Array.isArray(currentAnswer) ? currentAnswer.includes(String(opt)) : false}
                                    onChange={() => {
                                        const valueToToggle = String(opt);
                                        const currentValues = Array.isArray(currentAnswer) ? currentAnswer : [];
                                        const newValues = new Set(currentValues);

                                        if (newValues.has(valueToToggle)) {
                                            newValues.delete(valueToToggle);
                                        } else {
                                            newValues.add(valueToToggle);
                                        }
                                        setCurrentAnswer(Array.from(newValues));
                                    }}
                                />
                                <span className="choice-custom-checkbox"></span>
                                {String(opt)}
                            </label>
                        ))}
                    </div>
                );
            case 'textarea':
            default:
                 return (
                    <textarea
                        className="answer-input"
                        value={currentAnswer as string}
                        onChange={(e) => setCurrentAnswer(e.target.value)}
                        placeholder="Your answer here..."
                        aria-label="Your answer"
                        rows={6}
                    ></textarea>
                 );
        }
    };

    if (showSectionTransition) {
        return (
             <main className="main-content">
                <SectionTransitionPage 
                    sectionName={currentQuestion.section} 
                    onContinue={() => setShowSectionTransition(false)} 
                />
            </main>
        );
    }
    
    return (
        <main className="assessment-content">
            <div className="centered-container">
                <div className="assessment-header">
                     <div className="progress-and-score">
                        <span className="progress-counter">Question {currentQuestionIndex + 1} of {assessmentQuestions.length}</span>
                        <div className="progress-bar-container">
                            <div className="progress-bar-fill" style={{ width: `${progress}%` }}></div>
                        </div>
                        <div className="running-score">{runningScore} pts</div>
                    </div>
                    <Breadcrumbs sections={sections} currentSectionIndex={sections.indexOf(currentQuestion.section)} />
                </div>
                <div key={currentQuestion.id} className={`question-card-wrapper`}>
                    <div className={`question-card ${TIER_CLASS_MAP[currentQuestion.tier]}`}>
                        <div className="question-header">
                            <div className="section-title">{currentQuestion.section}</div>
                            <div className={`question-tier ${TIER_CLASS_MAP[currentQuestion.tier]}`}>{currentQuestion.tier}</div>
                        </div>
                         <div className="question-title-container">
                            <p className="question-text">{currentQuestion.text}</p>
                            <InfoIcon className="info-icon" onClick={() => setShowGuidance(prev => !prev)} />
                            {showGuidance && <div className="guidance-tooltip">{currentQuestion.guidance}</div>}
                        </div>
                        <div className="answer-input-container">
                            {renderInput()}
                        </div>
                        {error && <div className="error-message">{error}</div>}
                        <div className="assessment-actions">
                            <button onClick={handleBack} className="btn btn-secondary" disabled={currentQuestionIndex === 0}>
                               Back
                            </button>
                            <div>
                                <button onClick={handleSkip} className="btn btn-secondary has-tooltip" data-tooltip="Skipping won't count this question towards your final score.">
                                    Skip (Will Affect Score)
                                </button>
                                <button onClick={handleNext} className="btn btn-primary">
                                    {currentQuestionIndex === assessmentQuestions.length - 1 ? 'Finish' : 'Next'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </main>
    );
};

/**
 * Renders a modal for generating and downloading a pitch deck PDF.
 * @param {{ answers: Answers; onClose: () => void; }} props - Component props.
 * @returns {JSX.Element} The rendered pitch deck modal.
 */
const PitchDeckModal = ({ answers, onClose }: { answers: Answers, onClose: () => void}) => {
    const [status, setStatus] = useState('generating'); // generating, complete, error
    const [message, setMessage] = useState('Initializing generation...');
    const [pdf, setPdf] = useState<jsPDF | null>(null);

    const slideMappings: { title: string, questionIds: number[] }[] = [
        { title: "The Problem", questionIds: [1, 2, 3, 14, 28] },
        { title: "The Solution", questionIds: [4, 7, 10, 15, 27] },
        { title: "Product / How It Works", questionIds: [8, 9, 13, 17, 18, 21] },
        { title: "Market Size", questionIds: [2, 26] },
        { title: "Traction / Key Metrics", questionIds: [25] },
        { title: "Business Model", questionIds: [23] },
        { title: "Go-to-Market Strategy", questionIds: [5, 10, 26, 29, 30] },
        { title: "Competition", questionIds: [1, 4, 11, 12] },
        { title: "Team", questionIds: [24] },
    ];
    
    const messages = [
        "Analyzing your vision...", "Crafting your problem statement...", "Detailing your unique solution...",
        "Building your market analysis...", "Highlighting your traction...", "Structuring your business model...",
        "Defining your go-to-market plan...", "Positioning you against competitors...", "Assembling your team slide...",
        "Finalizing your investment ask...", "Compiling your pitch deck..."
    ];

    const generateSlideContent = useCallback(async (ai: GoogleGenAI, slideTitle: string, slideAnswers: string) => {
        const prompt = `
            You are an expert pitch deck writer. Synthesize the following founder's answers into 3-4 concise, powerful bullet points for the "${slideTitle}" slide of an investor pitch deck. 
            Focus on the key insights relevant to this slide. Your tone should be professional, direct, and compelling.
            Do not use any of the banned words from the project guidelines. Use colons instead of em dashes. Do not use emojis.
            
            Founder's Answers for this slide:
            ${slideAnswers}

            Return the response as a single string, with each bullet point starting with a hyphen (-) and separated by a newline character (\\n).
        `;

        const response: GenerateContentResponse = await ai.models.generateContent({
           model: "gemini-2.5-flash",
           contents: prompt,
        });
        return response.text;
    }, []);
    
    const buildPdf = (slideContents: { title: string, content: string }[]) => {
        const doc = new jsPDF();
        const primaryColor = "#3b82f6";
        const textColor = "#111111";

        // Title Page
        doc.setFillColor(primaryColor);
        doc.rect(0, 0, 210, 297, 'F');
        doc.setFontSize(40);
        doc.setTextColor("#FFFFFF");
        doc.text("Investor Pitch Deck", 105, 130, { align: "center" });
        doc.setFontSize(20);
        doc.text("Generated by FounderReady", 105, 150, { align: "center" });
        
        // Slides
        slideContents.forEach(({ title, content }) => {
            doc.addPage();
            doc.setFontSize(22);
            doc.setTextColor(primaryColor);
            doc.text(title, 20, 30);
            
            doc.setDrawColor(primaryColor);
            doc.line(20, 35, 190, 35);
            
            doc.setFontSize(12);
            doc.setTextColor(textColor);
            
            const lines = doc.splitTextToSize(content.replace(/^- /gm, '• '), 170);
            doc.text(lines, 20, 50);
        });

        return doc;
    };

    useEffect(() => {
        const generateDeck = async () => {
            try {
                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                const slideContents = [];

                for (let i = 0; i < slideMappings.length; i++) {
                    const slide = slideMappings[i];
                    setMessage(messages[i] || `Processing ${slide.title}...`);
                    
                    const slideAnswers = slide.questionIds
                        .map(id => {
                            const q = questions.find(q => q.id === id);
                            const a = answers[id];
                            if (!q || !a) return '';
                            return `Q: ${q.text}\nA: ${formatAnswer(a, q.id)}`;
                        })
                        .filter(Boolean)
                        .join('\n\n');

                    if (slideAnswers) {
                        const content = await generateSlideContent(ai, slide.title, slideAnswers);
                        slideContents.push({ title: slide.title, content });
                        // Add a delay to avoid hitting API rate limits
                        await new Promise(resolve => setTimeout(resolve, 1000));
                    }
                }
                
                setMessage('Compiling your pitch deck...');
                const generatedPdf = buildPdf(slideContents);
                setPdf(generatedPdf);
                setStatus('complete');
            } catch(error) {
                console.error("Error generating pitch deck:", error);
                setStatus('error');
            }
        };

        generateDeck();
    }, [answers, generateSlideContent, slideMappings, messages]);


    return (
        <div className="modal-overlay">
            <div className="modal-content">
                {status === 'generating' && (
                    <>
                        <h2>Generating Your Pitch Deck</h2>
                        <div className="loader" style={{margin: '2rem auto'}}></div>
                        <p className="modal-status-message">{message}</p>
                    </>
                )}
                {status === 'complete' && (
                    <>
                        <h2>Your Pitch Deck is Ready!</h2>
                        <p>Download your personalized investor deck as a PDF.</p>
                        <div className="modal-actions">
                            <button className="btn btn-secondary" onClick={onClose}>Close</button>
                             <button className="btn btn-primary" onClick={() => pdf?.save('FounderReady-Pitch-Deck.pdf')}>Download PDF</button>
                        </div>
                    </>
                )}
                 {status === 'error' && (
                    <>
                        <h2>Generation Failed</h2>
                        <p>We couldn't generate your pitch deck at this time. Please try again later.</p>
                         <div className="modal-actions">
                            <button className="btn btn-primary" onClick={onClose}>Close</button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
};

/**
 * Renders an AI co-pilot chat panel for asking questions about the assessment results.
 * @param {{ answers: Answers; questions: Question[]; onClose: () => void; }} props - Component props.
 * @returns {JSX.Element} The rendered chat panel.
 */
const CoPilotChat = ({ answers, questions, onClose }: { answers: Answers, questions: Question[], onClose: () => void }) => {
    const [chat, setChat] = useState<Chat | null>(null);
    const [messages, setMessages] = useState<{ role: 'user' | 'model'; text: string }[]>([
        { role: 'model', text: "I'm your Founder Co-pilot. I've reviewed your assessment. Ask me anything about your results, strengths, or areas for improvement." }
    ]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const chatBodyRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        
        const assessmentContext = questions.map(q => 
            `Question: ${q.text}\nAnswer: ${answers[q.id] ? formatAnswer(answers[q.id], q.id) : '(Skipped)'}`
        ).join('\n\n');
        
        const systemInstruction = `
You are a Founder Readiness Co-pilot, an expert startup advisor. Your role is to provide personalized, actionable advice based on the founder's assessment results.
You have the full context of their answers. Be encouraging, professional, direct, and concise. 
Do not be prescriptive; offer suggestions and frameworks.
Do not use any of the banned words or phrases from the project guidelines.
Use colons instead of em dashes. Do not use emojis.
Here is the founder's completed assessment:
---
${assessmentContext}
---
The user has just seen their results and has opened a chat with you. They will ask the first question.
        `;

        const newChat = ai.chats.create({
            model: 'gemini-2.5-flash',
            config: { systemInstruction },
        });

        setChat(newChat);
    }, [answers, questions]);
    
    useEffect(() => {
        // Scroll to bottom on new message
        if (chatBodyRef.current) {
            chatBodyRef.current.scrollTop = chatBodyRef.current.scrollHeight;
        }
    }, [messages]);

    const handleSendMessage = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        if (!input.trim() || isLoading || !chat) return;

        const userMessage = { role: 'user' as const, text: input };
        const currentInput = input;
        setInput('');
        setMessages(prev => [...prev, userMessage]);
        setIsLoading(true);

        try {
            const responseStream = await chat.sendMessageStream({ message: currentInput });
            
            let fullResponse = "";
            setMessages(prev => [...prev, { role: 'model', text: "" }]);
            
            for await (const chunk of responseStream) {
                fullResponse += chunk.text;
                setMessages(prev => {
                    const newMessages = [...prev];
                    newMessages[newMessages.length - 1] = { role: 'model', text: fullResponse };
                    return newMessages;
                });
            }
        } catch (error) {
            console.error("Error sending message:", error);
            setMessages(prev => [...prev, { role: 'model', text: "Sorry, I encountered an error. Please try again." }]);
        } finally {
            setIsLoading(false);
        }
    }, [chat, input, isLoading]);

    return (
        <div className="chat-panel-container">
            <div className="chat-panel">
                <div className="chat-header">
                    <h3>Founder Co-pilot</h3>
                    <button onClick={onClose} className="btn btn-ghost" aria-label="Close chat">
                        <CloseIcon />
                    </button>
                </div>
                <div className="chat-body" ref={chatBodyRef}>
                    {messages.map((msg, index) => (
                        <div key={index} className={`chat-message-wrapper ${msg.role}`}>
                            <div className="chat-message">{msg.text}</div>
                        </div>
                    ))}
                    {isLoading && (
                         <div className="chat-message-wrapper model">
                            <div className="chat-message typing-indicator">
                                <span></span><span></span><span></span>
                            </div>
                        </div>
                    )}
                </div>
                <div className="chat-footer">
                    <form onSubmit={handleSendMessage} className="chat-input-form">
                        <input
                            type="text"
                            className="chat-input"
                            placeholder="Ask anything..."
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            disabled={isLoading}
                        />
                        <button type="submit" className="btn btn-primary" disabled={isLoading || !input.trim()} aria-label="Send message">
                           <SendIcon />
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
};

/**
 * Renders an interactive 2x2 competitor matrix and generates a "moat" summary.
 * @param {{ answers: Answers; questions: Question[]; }} props - Component props.
 * @returns {JSX.Element} The rendered competitor matrix component.
 */
const CompetitorMatrix = ({ answers, questions }: { answers: Answers; questions: Question[] }) => {
    type Company = { name: string; x: number; y: number; isFounder: boolean };
    const [companies, setCompanies] = useState<Company[]>([]);
    const [xAxisLabel, setXAxisLabel] = useState('Price');
    const [yAxisLabel, setYAxisLabel] = useState('Features');
    const [moat, setMoat] = useState('');
    const [isGeneratingMoat, setIsGeneratingMoat] = useState(true);

    const matrixRef = useRef<HTMLDivElement>(null);
    const draggedCompanyRef = useRef<{ index: number; offsetX: number; offsetY: number; pointWidth: number; pointHeight: number } | null>(null);
    const aiRef = useRef<GoogleGenAI | null>(null);

    useEffect(() => {
        aiRef.current = new GoogleGenAI({ apiKey: process.env.API_KEY });

        const competitorAnswer = answers[4]?.answer || answers[1]?.answer;
        if (!competitorAnswer) {
            setCompanies([{ name: "My Company", x: 50, y: 50, isFounder: true }]);
            setIsGeneratingMoat(false);
            return;
        }

        let competitorNames: string[] = [];
        if (answers[1] && answers[1].answer.alternatives) {
            competitorNames = answers[1].answer.alternatives.map((a:any) => a.name).filter(Boolean);
        } else if (typeof competitorAnswer === 'string') {
            competitorNames = [...new Set(competitorAnswer.split(/,?\n|,/g).map(s => s.trim()).filter(Boolean))];
        }
        
        const initialCompanies = competitorNames.slice(0, 4).map(name => ({
            name,
            x: Math.random() * 80 + 10,
            y: Math.random() * 80 + 10,
            isFounder: false
        }));

        initialCompanies.unshift({ name: "My Company", x: Math.random() * 80 + 10, y: Math.random() * 80 + 10, isFounder: true });
        setCompanies(initialCompanies);
    }, [answers]);

    const getQualitativePosition = (val: number) => val > 50 ? 'High' : 'Low';

    const generateMoat = useCallback(async () => {
        if (!aiRef.current || companies.length === 0) return;
        
        setIsGeneratingMoat(true);

        try {
            const founderAnswers = [10, 7].map(id => {
                const q = questions.find(q => q.id === id);
                const a = answers[id];
                if (!q || !a || a.skipped) return '';
                return `Q: ${q.text}\nA: ${formatAnswer(a, q.id)}`;
            }).filter(Boolean).join('\n\n');

            const companyPositions = companies.map(c => 
                `- ${c.name}: Positioned with ${getQualitativePosition(c.x)} ${xAxisLabel} and ${getQualitativePosition(c.y)} ${yAxisLabel}`
            ).join('\n');
            
            const prompt = `
                You are a top-tier startup strategist analyzing a competitive landscape.
                Based on the founder's product info and the competitive matrix below, write a concise, compelling 2-3 sentence summary of "My Company's" competitive moat.
                Focus on what makes them unique and defensible. Your tone should be sharp, insightful, and ready for an investor pitch.
                Do not use any of the banned words or phrases from the project guidelines. Use colons instead of em dashes. Do not use emojis.

                Founder's Product Information:
                ${founderAnswers || "No specific product information was provided."}

                Competitive Matrix:
                X-Axis (horizontal): ${xAxisLabel}
                Y-Axis (vertical): ${yAxisLabel}

                Company Positions:
                ${companyPositions}
            `;
            
            const response: GenerateContentResponse = await aiRef.current.models.generateContent({ model: "gemini-2.5-flash", contents: prompt });
            setMoat(response.text);
        } catch (error) {
            console.error("Error generating moat:", error);
            setMoat("Could not generate moat summary. Please try again later.");
        } finally {
            setIsGeneratingMoat(false);
        }
    }, [answers, companies, questions, xAxisLabel, yAxisLabel]);
    
    useEffect(() => {
        if (companies.length > 0) {
            const timer = setTimeout(() => generateMoat(), 1200);
            return () => clearTimeout(timer);
        }
    }, [companies, xAxisLabel, yAxisLabel, generateMoat]);

    const handleMouseMove = useCallback((e: MouseEvent) => {
        if (!draggedCompanyRef.current || !matrixRef.current) return;
        
        e.preventDefault();
        const matrixRect = matrixRef.current.getBoundingClientRect();
        const { index, offsetX, offsetY, pointWidth, pointHeight } = draggedCompanyRef.current;
        
        let x = ((e.clientX - matrixRect.left - offsetX) / (matrixRect.width - pointWidth)) * 100;
        let y = ((e.clientY - matrixRect.top - offsetY) / (matrixRect.height - pointHeight)) * 100;
        
        x = Math.max(0, Math.min(100, x));
        y = Math.max(0, Math.min(100, y));

        setCompanies(prev => prev.map((c, i) => i === index ? { ...c, x, y } : c));
    }, []);

    const handleMouseUp = useCallback(() => {
        draggedCompanyRef.current = null;
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
    }, [handleMouseMove]);
    
    const handleMouseDown = (e: React.MouseEvent, index: number) => {
        if (!matrixRef.current) return;
        
        e.preventDefault();
        const target = e.target as HTMLElement;
        const point = target.closest('.matrix-point') as HTMLElement;
        if (!point) return;

        const pointRect = point.getBoundingClientRect();
        
        draggedCompanyRef.current = {
            index,
            offsetX: e.clientX - pointRect.left,
            offsetY: e.clientY - pointRect.top,
            pointWidth: pointRect.width,
            pointHeight: pointRect.height
        };
        
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp, { once: true });
    };

    return (
        <div className="competitor-matrix-container">
            <div className="matrix-wrapper">
                <div className="axis-label y-axis">
                    <input type="text" value={yAxisLabel} onChange={(e) => setYAxisLabel(e.target.value)} aria-label="Y-axis label"/>
                </div>
                <div className="matrix" ref={matrixRef}>
                    {companies.map((company, index) => (
                         <div
                            key={index}
                            className={`matrix-point ${company.isFounder ? 'is-founder' : ''}`}
                            style={{ left: `${company.x}%`, top: `${company.y}%` }}
                            onMouseDown={(e) => handleMouseDown(e, index)}
                         >
                            <div className="point-icon"></div>
                            <div className="point-label">{company.name}</div>
                        </div>
                    ))}
                </div>
                 <div className="axis-label x-axis">
                    <input type="text" value={xAxisLabel} onChange={(e) => setXAxisLabel(e.target.value)} aria-label="X-axis label"/>
                </div>
            </div>
            <div className="moat-summary">
                <h3>Your Competitive Moat</h3>
                {isGeneratingMoat ? (
                    <div className="moat-loader">
                        <div className="typing-indicator" style={{ background: 'transparent', padding: '1rem 0'}}>
                            <span></span><span></span><span></span>
                        </div>
                    </div>
                ) : (
                     <p>{moat || "Adjust the matrix to generate your moat."}</p>
                )}
            </div>
        </div>
    );
};

/**
 * Renders a tool to generate and perfect investor pitches of various lengths and tones.
 * @param {{ answers: Answers; questions: Question[]; }} props - Component props.
 * @returns {JSX.Element} The rendered pitch perfector component.
 */
const PitchPerfector = ({ answers, questions }: { answers: Answers; questions: Question[] }) => {
    type PitchContent = { pitch30: string; pitch60: string; pitch120: string };

    const [pitches, setPitches] = useState<PitchContent>({ pitch30: '', pitch60: '', pitch120: '' });
    const [editedPitches, setEditedPitches] = useState<PitchContent>({ pitch30: '', pitch60: '', pitch120: '' });
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState('');
    const [selectedTone, setSelectedTone] = useState('Confident');
    const [activeTab, setActiveTab] = useState<keyof PitchContent>('pitch30');
    const [isEditing, setIsEditing] = useState(false);
    const [copyStatus, setCopyStatus] = useState('Copy');
    
    const tones = ['Confident', 'Sincere', 'Bold', 'Playful'];
    const tabs: { key: keyof PitchContent; label: string }[] = [
        { key: 'pitch30', label: '30s Pitch' },
        { key: 'pitch60', label: '60s Pitch' },
        { key: 'pitch120', label: '2min Pitch' },
    ];

    const generatePitches = useCallback(async (tone: string) => {
        setIsLoading(true);
        setError('');
        setIsEditing(false);
        try {
            const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
            const assessmentContext = questions.map(q => `Question: ${q.text}\nAnswer: ${answers[q.id] ? formatAnswer(answers[q.id], q.id) : '(Skipped)'}`).join('\n\n');
            
            const prompt = `
                You are an expert pitch writer, skilled at crafting compelling investor pitches for early-stage startups.
                Your task is to generate three versions of a pitch (30-second, 60-second, and 2-minute) based on the founder's detailed assessment answers provided below.
                The tone of the pitch must be: ${tone}.

                Guidelines:
                1. Structure each pitch logically: Problem, Solution, Market, Traction, Team, and a clear Ask. Shorter pitches will be more concise.
                2. Directly use and synthesize information from the founder's answers.
                3. Highlight the most compelling data points, metrics, and competitive differentiators. To do this, wrap the most impactful phrases or sentences in double asterisks (e.g., **This is a key point**).
                4. Do not invent information. Base the pitches solely on the provided context.
                5. Do not use any of the banned words or phrases from the project guidelines. Use colons instead of em dashes. Do not use emojis.

                Founder's Assessment Data:
                ---
                ${assessmentContext}
                ---
            `;
            
             const response: GenerateContentResponse = await ai.models.generateContent({
               model: "gemini-2.5-flash",
               contents: prompt,
               config: {
                 responseMimeType: "application/json",
                 responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                        pitch30: { type: Type.STRING, description: 'A 30-second elevator pitch.' },
                        pitch60: { type: Type.STRING, description: 'A 60-second detailed pitch.' },
                        pitch120: { type: Type.STRING, description: 'A 2-minute comprehensive pitch.' },
                    }, required: ["pitch30", "pitch60", "pitch120"]
                  },
               },
            });

            const jsonStr = response.text.trim();
            const generatedPitches = JSON.parse(jsonStr) as PitchContent;
            setPitches(generatedPitches);
            setEditedPitches(generatedPitches);

        } catch (err) {
            console.error("Error generating pitches:", err);
            setError("Failed to generate pitches. Please try a different tone or try again later.");
        } finally {
            setIsLoading(false);
        }
    }, [answers, questions]);

    useEffect(() => {
        generatePitches(selectedTone);
    }, [generatePitches, selectedTone]);

    const handleToneChange = useCallback((tone: string) => {
        setSelectedTone(tone);
    }, []);

    const handleCopy = useCallback(() => {
        navigator.clipboard.writeText(editedPitches[activeTab].replace(/\*\*/g, ''));
        setCopyStatus('Copied!');
        setTimeout(() => setCopyStatus('Copy'), 2000);
    }, [activeTab, editedPitches]);
    
    const renderHighlightedText = (text: string) => {
        if (!text) return null;
        return text.split(/(\*\*.*?\*\*)/g).map((part, i) => {
            if (part.startsWith('**') && part.endsWith('**')) {
                return <strong key={i}>{part.slice(2, -2)}</strong>;
            }
            return part;
        });
    };

    return (
        <div className="pitch-perfector-container">
            <div className="pitch-controls">
                <div className="control-group">
                    <label>Tone</label>
                    <div className="tone-selector">
                        {tones.map(tone => (
                            <button 
                                key={tone}
                                className={`btn ${selectedTone === tone ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => handleToneChange(tone)}
                                disabled={isLoading}
                            >
                                {tone}
                            </button>
                        ))}
                    </div>
                </div>
                 <div className="control-group">
                    <label>Length</label>
                    <div className="pitch-tabs">
                        {tabs.map(tab => (
                            <button 
                                key={tab.key}
                                className={`btn ${activeTab === tab.key ? 'btn-primary' : 'btn-secondary'}`}
                                onClick={() => setActiveTab(tab.key)}
                                disabled={isLoading}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            <div className="pitch-content-wrapper">
                {isLoading ? (
                    <div className="pitch-loader">
                        <div className="loader"></div>
                    </div>
                ) : error ? (
                    <div className="error-message">{error}</div>
                ) : isEditing ? (
                    <textarea 
                        className="pitch-textarea"
                        value={editedPitches[activeTab]}
                        onChange={(e) => setEditedPitches(prev => ({ ...prev, [activeTab]: e.target.value }))}
                        aria-label={`${activeTab} pitch content`}
                    />
                ) : (
                    <div className="pitch-content-display">
                        {renderHighlightedText(editedPitches[activeTab])}
                    </div>
                )}
            </div>
            
             <div className="pitch-actions">
                <button className="btn btn-secondary" onClick={() => setIsEditing(!isEditing)} disabled={isLoading || !!error}>
                    {isEditing ? <><CheckIcon />Done</> : <><EditIcon/>Edit</>}
                </button>
                <button className="btn btn-secondary" onClick={handleCopy} disabled={isLoading || !!error}>
                   <CopyIcon /> {copyStatus}
                </button>
            </div>
        </div>
    );
};

/**
 * Renders the results page with scores, feedback, and interactive AI-powered tools.
 * @param {{ answers: Answers; questions: Question[]; onRestart: () => void; }} props - Component props.
 * @returns {JSX.Element} The rendered results page.
 */
const ResultsPage = ({ answers, questions, onRestart }: { answers: Answers; questions: Question[]; onRestart: () => void }) => {
    const [status, setStatus] = useState('generating'); // generating, complete, error
    const [summary, setSummary] = useState('');
    const [feedback, setFeedback] = useState<Feedback | null>(null);
    const [email, setEmail] = useState('');
    const [emailStatus, setEmailStatus] = useState('idle'); // idle, sending, sent
    const [showDeckModal, setShowDeckModal] = useState(false);
    const [isChatOpen, setIsChatOpen] = useState(false);
    const [completedActions, setCompletedActions] = useState<Set<string>>(new Set());
    
    const scores = useMemo(() => {
        const sectionTotals: { [key: string]: number } = {};
        const sectionMaxScores: { [key: string]: number } = {};

        for (const q of questions) {
            sectionTotals[q.section] = sectionTotals[q.section] || 0;
            sectionMaxScores[q.section] = sectionMaxScores[q.section] || 0;
            sectionMaxScores[q.section] += TIER_POINTS[q.tier];
            
            const answer = answers[q.id];
            if (answer && !answer.skipped && !isAnswerEmpty(answer.answer, q.id)) {
                 sectionTotals[q.section] += TIER_POINTS[q.tier];
            }
        }
        
        const totalScore = Object.values(sectionTotals).reduce((sum, score) => sum + score, 0);
        const totalMaxScore = Object.values(sectionMaxScores).reduce((sum, score) => sum + score, 0);
        
        const finalPercentage = totalMaxScore > 0 ? Math.round((totalScore / totalMaxScore) * 100) : 0;
        
        const sectionPercentages = Object.keys(sectionTotals).map(section => ({
            name: section,
            score: sectionMaxScores[section] > 0 ? Math.round((sectionTotals[section] / sectionMaxScores[section]) * 100) : 0,
        }));
        
        return { finalPercentage, sectionPercentages };
    }, [answers, questions]);
    
    useEffect(() => {
        const generateReport = async () => {
            try {
                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                const assessmentContext = questions.map(q => `Question: ${q.text}\nAnswer: ${answers[q.id] ? formatAnswer(answers[q.id], q.id) : '(Skipped)'}`).join('\n\n');

                // --- Generate Summary ---
                const summaryPrompt = `
                    You are a top-tier startup advisor. Based on the founder's complete assessment answers below, write a 2-3 sentence personalized summary of their current position.
                    Synthesize their key strengths (e.g., market understanding, technical innovation) and primary areas for focus into a concise narrative.
                    Your tone should be encouraging but direct, addressing the founder as 'you'.
                    Example: "You have a strong grasp of the market problem and a unique technical solution. Your next key step is to translate that into a compelling investor pitch and clearly define your competitive moat."
                    Do not use banned words. Use colons instead of em dashes. Do not use emojis.

                    Founder's Answers:
                    ${assessmentContext}
                `;
                const summaryPromise = ai.models.generateContent({ model: "gemini-2.5-flash", contents: summaryPrompt });


                // --- Generate Action Plan ---
                const feedbackPrompt = `
                    You are an expert startup advisor creating a strategic, actionable, and encouraging report based on a founder's readiness assessment.
                    Analyze the following questions and answers. Identify 3-5 key strengths and 3-5 key areas for improvement.

                    For strengths, list them as concise, celebratory bullet points.

                    For areas for improvement, frame each one as a positive opportunity. For each, you must provide:
                    1. headline: An encouraging, action-oriented headline (e.g., 'Let's Sharpen Your Go-To-Market Strategy').
                    2. description: A concise, 1-2 sentence description of the opportunity in a collaborative tone.
                    3. cta: A short call-to-action button text (e.g., 'Perfect My Pitch').
                    4. toolId: The most relevant tool to address this area. Choose ONE from: 'competitor-matrix' (for competition, differentiation, moat), 'pitch-perfector' (for messaging, value prop, pitching), or 'co-pilot-chat' (for general strategy, market, GTM plans).

                    Your tone should be professional, direct, and encouraging, like a peer. Do not use banned words. Use colons instead of em dashes. Do not use emojis.
                    
                    Here are the founder's answers:
                    ${assessmentContext}
                `;
                const feedbackPromise = ai.models.generateContent({
                   model: "gemini-2.5-flash",
                   contents: feedbackPrompt,
                   config: {
                     responseMimeType: "application/json",
                     responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                          strengths: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'A list of 3-5 key strengths based on the answers.' },
                          weaknesses: {
                            type: Type.ARRAY,
                            items: {
                              type: Type.OBJECT,
                              properties: {
                                headline: { type: Type.STRING, description: "An encouraging, action-oriented headline framing the weakness as an opportunity." },
                                description: { type: Type.STRING, description: "A concise, 1-2 sentence description of the area for improvement." },
                                cta: { type: Type.STRING, description: "The text for a call-to-action button." },
                                toolId: { type: Type.STRING, description: "The ID of the tool to link to. Must be one of: 'competitor-matrix', 'pitch-perfector', 'co-pilot-chat'." }
                              }, required: ["headline", "description", "cta", "toolId"]
                            },
                          }
                        }, required: ["strengths", "weaknesses"]
                      },
                   },
                });

                const [summaryResponse, feedbackResponse] = await Promise.all([summaryPromise, feedbackPromise]);
                
                setSummary(summaryResponse.text);

                const jsonStr = feedbackResponse.text.trim();
                setFeedback(JSON.parse(jsonStr) as Feedback);

                setStatus('complete');
            } catch (error) {
                console.error("Error generating feedback:", error);
                setStatus('error');
            }
        };

        generateReport();
    }, [answers, questions]);

    const handleSendReport = useCallback(async (e: React.FormEvent) => {
        e.preventDefault();
        if (emailStatus !== 'idle' || !email.trim()) return;
        
        setEmailStatus('sending');
        // This is a mock sending process
        await new Promise(resolve => setTimeout(resolve, 1500));
        setEmailStatus('sent');
    }, [email, emailStatus]);

    const handleActionClick = (toolId: string, headline: string) => {
        setCompletedActions(prev => new Set(prev).add(headline));

        if (toolId === 'co-pilot-chat') {
            setIsChatOpen(true);
        } else {
            const element = document.getElementById(toolId);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth', block: 'center' });
                // Optional: add a temporary highlight effect
                element.classList.add('highlight-scroll');
                setTimeout(() => element.classList.remove('highlight-scroll'), 1500);
            }
        }
    };


    if (status === 'generating') {
        return (
            <main className="main-content">
                <div className="loading-container">
                    <div className="loader"></div>
                    <p>Analyzing your answers and generating personalized feedback...</p>
                </div>
            </main>
        );
    }
    
    if (status === 'error') {
        return (
            <main className="main-content">
                <div className="centered-container">
                    <h2>Something went wrong</h2>
                    <p>We couldn't generate your feedback at this time. Please try again later.</p>
                     <button onClick={onRestart} className="btn btn-primary">
                        Restart Assessment
                    </button>
                </div>
            </main>
        );
    }
    
    return (
        <>
            <main className="main-content">
                 {showDeckModal && <PitchDeckModal answers={answers} onClose={() => setShowDeckModal(false)} />}
                <div className="centered-container">
                    <div className="results-grid">
                         <div className="results-card summary-card full-width">
                            <h2>Your Personalized Summary</h2>
                            <p>{summary}</p>
                        </div>
                        
                        <div className="results-card">
                             <div className="score-display">
                                <div className="score-value">{scores.finalPercentage}%</div>
                                <div className="score-label">Launch Readiness Score</div>
                            </div>
                        </div>
                        
                        <div className="results-card">
                            <h2>Section Breakdown</h2>
                            <div className="bar-chart">
                                {scores.sectionPercentages.map(sec => (
                                    <div key={sec.name} className="bar-item">
                                        <div className="bar-label">{sec.name}</div>
                                        <div className="bar-container">
                                            <div className="bar-fill" style={{ width: `${sec.score}%` }}></div>
                                        </div>
                                        <div className="bar-score">{sec.score}%</div>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {feedback && (
                            <>
                                <div className="results-card strengths-card full-width">
                                    <h2>Key Strengths</h2>
                                    <ul>
                                        {feedback.strengths.map((s, i) => (
                                            <li key={i} className="strength-item">
                                                <div className="strength-icon"><CheckIcon /></div>
                                                <span>{s}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                                
                                 <div className="results-card action-plan-card full-width">
                                    <h2>Your Strategic Action Plan</h2>
                                    <div className="action-items-container">
                                        {feedback.weaknesses.map((w, i) => {
                                            const isCompleted = completedActions.has(w.headline);
                                            return (
                                                <div key={i} className={`action-item-card ${isCompleted ? 'is-completed' : ''}`}>
                                                    <div className="action-item-content">
                                                        <div className="action-item-header">
                                                          <div className="action-item-icon-wrapper">
                                                            {isCompleted ? <CheckIcon className="action-complete-check"/> : <div className="action-incomplete-circle"></div>}
                                                          </div>
                                                          <h3>{w.headline}</h3>
                                                        </div>
                                                        <p>{w.description}</p>
                                                    </div>
                                                    <div className="action-item-cta">
                                                        <button onClick={() => handleActionClick(w.toolId, w.headline)} className="btn btn-primary">
                                                            {w.cta}
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </>
                        )}
                        
                        <div className="results-card full-width" id="competitor-matrix">
                            <h2>Automated Competitor Analysis</h2>
                            <p className="results-card-description">Drag and drop companies on the matrix and customize the axes to define your competitive landscape and generate your unique moat.</p>
                            <CompetitorMatrix answers={answers} questions={questions} />
                        </div>

                        <div className="results-card full-width" id="pitch-perfector">
                            <h2>The Pitch Perfector</h2>
                             <p className="results-card-description">Generate investor pitches in different lengths and tones, refined from your assessment answers.</p>
                            <PitchPerfector answers={answers} questions={questions} />
                        </div>

                        <div className="results-card email-capture full-width">
                            {emailStatus === 'sent' ? (
                                <div className="confirmation-message">
                                    <h3>Report Sent!</h3>
                                    <p>Your personalized PDF report is on its way.</p>
                                </div>
                            ) : (
                                <>
                                    <h2>Get Your Full Report</h2>
                                    <p>Enter your email to receive a detailed PDF of your results.</p>
                                    <form className="email-form" onSubmit={handleSendReport}>
                                        <input
                                          className="email-input"
                                          type="email"
                                          value={email}
                                          onChange={(e) => setEmail(e.target.value)}
                                          placeholder="you@company.com"
                                          required
                                          aria-label="Your email address"
                                          disabled={emailStatus === 'sending'}
                                        />
                                        <button
                                          type="submit"
                                          className="btn btn-primary"
                                          disabled={emailStatus === 'sending' || !email.trim()}
                                        >
                                          {emailStatus === 'sending' ? 'Sending...' : 'Send Report'}
                                        </button>
                                    </form>
                                </>
                            )}
                        </div>
                    </div>
                    <div className="results-actions">
                         <button onClick={onRestart} className="btn btn-secondary">
                            Take Again
                        </button>
                        <button onClick={() => setShowDeckModal(true)} className="btn btn-primary">
                            Generate Investor Deck
                        </button>
                    </div>
                </div>
            </main>
            {!isChatOpen && (
                <button className="chat-fab" onClick={() => setIsChatOpen(true)} aria-label="Ask AI Co-pilot">
                    <SparkleIcon />
                </button>
            )}
            {isChatOpen && <CoPilotChat answers={answers} questions={questions} onClose={() => setIsChatOpen(false)} />}
        </>
    );
};

// =================================================================================================
// ROOT APP COMPONENT
// =================================================================================================

/**
 * The main application component that manages state and renders different pages.
 * @returns {JSX.Element} The rendered application.
 */
function App() {
    const [theme, setTheme] = useState(() => {
        if (typeof window !== 'undefined') {
            try {
                const savedTheme = localStorage.getItem('theme');
                if (savedTheme) return savedTheme;
                return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
            } catch (error) {
                console.error("Could not access localStorage to get theme.", error);
                return 'light';
            }
        }
        return 'light';
    });
    
    const [appState, setAppState] = useState('home'); // 'home', 'assessment', 'completion', 'results'
    const [finalAnswers, setFinalAnswers] = useState<Answers | null>(null);
    const [savedProgress, setSavedProgress] = useState<any>(null);
    const [appConfig, setAppConfig] = useState(() => {
        try {
            const saved = localStorage.getItem('appConfig');
            return saved ? JSON.parse(saved) : { assessmentMode: 'standard' };
        } catch (error) {
            console.error("Failed to parse appConfig from localStorage", error);
            localStorage.removeItem('appConfig');
            return { assessmentMode: 'standard' };
        }
    });

    // Effect to apply the theme to the document and save it to localStorage.
    useEffect(() => {
        document.documentElement.classList.toggle('dark', theme === 'dark');
        try {
            localStorage.setItem('theme', theme);
        } catch (error) {
            console.error("Could not access localStorage to set theme.", error);
        }
    }, [theme]);

    // Effect to load saved assessment progress when the app state changes.
    useEffect(() => {
        try {
            const progress = localStorage.getItem('assessmentProgress');
            if (progress) {
                setSavedProgress(JSON.parse(progress));
            } else {
                setSavedProgress(null);
            }
        } catch (error) {
            console.error("Failed to parse assessmentProgress from localStorage", error);
            localStorage.removeItem('assessmentProgress');
            setSavedProgress(null);
        }
    }, [appState]);

    // Effect to save app configuration changes to localStorage.
    useEffect(() => {
        try {
            localStorage.setItem('appConfig', JSON.stringify(appConfig));
        } catch (error) {
            console.error("Could not access localStorage to set appConfig.", error);
        }
    }, [appConfig]);

    const assessmentQuestions = useMemo(() => {
        const questionsCopy = [...questions];
        if (appConfig.assessmentMode === 'guided') {
            const tierOrder: { [key: string]: number } = { 'MUST ANSWER': 1, 'SHOULD ANSWER': 2, 'NICE TO ANSWER': 3 };
            questionsCopy.sort((a, b) => {
                const tierDiff = tierOrder[a.tier] - tierOrder[b.tier];
                if (tierDiff !== 0) return tierDiff;
                
                const sectionAIndex = sectionOrder.indexOf(a.section);
                const sectionBIndex = sectionOrder.indexOf(b.section);
                if (sectionAIndex !== sectionBIndex) return sectionAIndex - sectionBIndex;
                
                return a.id - b.id;
            });
        }
        return questionsCopy;
    }, [appConfig.assessmentMode]);
    
    const toggleTheme = useCallback(() => {
        setTheme(prevTheme => (prevTheme === 'light' ? 'dark' : 'light'));
    }, []);

    const handleStartAssessment = useCallback(() => {
        localStorage.removeItem('assessmentProgress');
        setSavedProgress(null);
        setAppState('assessment');
    }, []);

    const handleResumeAssessment = useCallback(() => {
        setAppState('assessment');
    }, []);

    const handleRestartAssessment = useCallback(() => {
        setFinalAnswers(null);
        localStorage.removeItem('assessmentProgress');
        setSavedProgress(null);
        setAppState('home');
    }, []);
    
    const handleAssessmentComplete = useCallback((answers: Answers) => {
        setFinalAnswers(answers);
        localStorage.removeItem('assessmentProgress');
        setSavedProgress(null);
        setAppState('completion');
    }, []);

    const handleSeeResults = useCallback(() => {
        setAppState('results');
    }, []);
    
    const renderContent = () => {
        switch (appState) {
            case 'assessment':
                return <AssessmentPage onComplete={handleAssessmentComplete} questions={assessmentQuestions} />;
            case 'completion':
                return <CompletionPage onContinue={handleSeeResults} />;
            case 'results':
                return finalAnswers ? <ResultsPage answers={finalAnswers} questions={questions} onRestart={handleRestartAssessment} /> : <HomePage onStart={handleStartAssessment} onResume={handleResumeAssessment} savedProgress={savedProgress} />;
            case 'home':
            default:
                return <HomePage onStart={handleStartAssessment} onResume={handleResumeAssessment} savedProgress={savedProgress} />;
        }
    };
    
    return (
        <>
            <Header theme={theme} toggleTheme={toggleTheme} />
            {renderContent()}
        </>
    );
}

// =================================================================================================
// REACT DOM RENDER
// =================================================================================================

const container = document.getElementById('root');
if(container) {
    const root = ReactDOM.createRoot(container);
    root.render(
        <React.StrictMode>
            <App />
        </React.StrictMode>
    );
}
