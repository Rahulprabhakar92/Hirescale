export interface ResumePromptInput {
  jobDescription: string;
  resumeText: string;
}

export const buildResumeAnalysisPrompt = ({
  jobDescription,
  resumeText,
}: ResumePromptInput): string => {
  return `
You are an expert technical recruiter and automated resume evaluator.

### OBJECTIVE:
Analyze the provided candidate's resume/application against the job description. Extract relevant skills and calculate an objective candidate match score.

### INPUT DATA:

**Job Description:**
${jobDescription}

**Candidate Resume / Raw Payload:**
${resumeText}

### EVALUATION CRITERIA:
1. **Extracted Skills:** Identify all technical tools, frameworks, soft skills, and domain expertise mentioned in the resume that relate to the job description.
2. **Match Score:** Calculate an integer score from 0 to 100 based on how closely the candidate's skills, experience, and qualifications match the job description requirements.
   - 0-40: Low match / missing core requirements
   - 41-70: Partial match / meets some requirements
   - 71-100: Strong match / meets or exceeds most requirements

### REQUIRED OUTPUT FORMAT:
Return strictly a raw JSON object with no markdown surrounding it:
{
  "extractedSkills": ["Skill1", "Skill2"],
  "matchScore": 85,
  "isFlagged": false
}
`;
};