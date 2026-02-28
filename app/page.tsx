'use client'

import React, { useState, useCallback, useMemo } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import parseLLMJson from '@/lib/jsonParser'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  FiHome, FiFileText, FiUsers, FiCalendar, FiMail,
  FiBriefcase, FiSearch, FiPlus, FiX,
  FiExternalLink, FiDownload, FiStar, FiAlertCircle,
  FiCheck, FiClock, FiMapPin, FiUser, FiBarChart2,
  FiTarget, FiDollarSign, FiSend, FiEdit, FiRefreshCw
} from 'react-icons/fi'

/* ─── Agent IDs ─── */
const AGENT_IDS = {
  sourcing: '69a20bc95988e359c641d66c',
  matching: '69a20bca5988e359c641d66e',
  evaluation: '69a20bcada0231e7be200e0c',
  scheduler: '69a20be123280dbe3341157c',
  analysis: '69a20bcb02d3f91219b9b3e4',
  negotiation: '69a20bcbbf1c1e2382dd5ede',
  offerLetter: '69a20bcbda0231e7be200e0e',
} as const

/* ─── Interfaces ─── */
interface JobRole {
  id: string
  title: string
  department: string
  description: string
  skills: string[]
  experienceRange: string
  salaryMin: number
  salaryMax: number
  status: 'active' | 'closed' | 'draft'
  createdAt: string
}

interface Candidate {
  id: string
  name: string
  currentTitle: string
  company: string
  location: string
  skills: string[]
  experienceYears: number
  profileSummary: string
  sourcePlatform: string
  profileUrl: string
  contactInfo: string
  stage: 'sourced' | 'matched' | 'evaluated' | 'scheduled' | 'interviewed' | 'offered'
  roleId: string
  compatibilityScore?: number
  skillMatchPercentage?: number
  skillGaps?: string[]
  strengths?: string[]
  aiReasoning?: string
  rank?: number
  assessmentData?: any
  interviewData?: any
  negotiationData?: any
  offerData?: any
}

interface Interview {
  id: string
  candidateId: string
  candidateName: string
  roleTitle: string
  date: string
  time: string
  duration: number
  panelists: string[]
  meetingLink: string
  status: string
  notes?: string
  analysisReport?: any
}

interface NegotiationEntry {
  type: 'user' | 'agent'
  message: string
  data?: any
  timestamp: string
}

interface ActivityItem {
  id: string
  action: string
  timestamp: string
  details: string
}

interface StatusMsg {
  type: 'success' | 'error' | 'info'
  text: string
}

/* ─── Stage Config ─── */
const STAGES = ['sourced', 'matched', 'evaluated', 'scheduled', 'interviewed', 'offered'] as const
const STAGE_COLORS: Record<string, string> = {
  sourced: 'hsl(197,37%,24%)',
  matched: 'hsl(173,58%,39%)',
  evaluated: 'hsl(43,74%,66%)',
  scheduled: 'hsl(27,87%,67%)',
  interviewed: 'hsl(12,76%,61%)',
  offered: 'hsl(142,71%,45%)',
}
const STAGE_LABELS: Record<string, string> = {
  sourced: 'Sourced',
  matched: 'Matched',
  evaluated: 'Evaluated',
  scheduled: 'Scheduled',
  interviewed: 'Interviewed',
  offered: 'Offered',
}

/* ─── Skeleton Component ─── */
function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse bg-muted rounded-lg ${className}`} />
}

/* ─── Score Gauge Component ─── */
function ScoreGauge({ score, size = 48 }: { score: number; size?: number }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  const pct = Math.min(Math.max(score, 0), 100)
  const offset = c - (pct / 100) * c
  const color = pct >= 80 ? 'hsl(173,58%,39%)' : pct >= 60 ? 'hsl(43,74%,66%)' : 'hsl(12,76%,61%)'
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="hsl(214,32%,91%)" strokeWidth={4} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4} strokeDasharray={c} strokeDashoffset={offset} strokeLinecap="round" />
      </svg>
      <span className="absolute text-xs font-semibold" style={{ color }}>{pct}</span>
    </div>
  )
}

/* ═══════════════════════ MAIN PAGE ═══════════════════════ */
export default function RecruitmentPage() {
  const [activeScreen, setActiveScreen] = useState('dashboard')

  const [roles, setRoles] = useState<JobRole[]>([])
  const [selectedRole, setSelectedRole] = useState<JobRole | null>(null)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null)
  const [showCandidateDetail, setShowCandidateDetail] = useState(false)
  const [interviews, setInterviews] = useState<Interview[]>([])
  const [negotiations, setNegotiations] = useState<Record<string, NegotiationEntry[]>>({})
  const [activities, setActivities] = useState<ActivityItem[]>([])

  const [loadingAgent, setLoadingAgent] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<StatusMsg | null>(null)
  const [showRoleForm, setShowRoleForm] = useState(false)
  const [detailTab, setDetailTab] = useState('match')
  const [roleFilter, setRoleFilter] = useState('all')

  const [roleForm, setRoleForm] = useState({ title: '', department: '', description: '', skillsInput: '', experienceRange: '', salaryMin: '', salaryMax: '' })
  const [scheduleForm, setScheduleForm] = useState({ candidateId: '', panelistEmails: '', startDate: '', endDate: '', duration: '60' })
  const [negoForm, setNegoForm] = useState({ budgetMin: '', budgetMax: '', candidateExpected: '', notes: '' })
  const [offerForm, setOfferForm] = useState({ startDate: '', finalSalary: '', bonus: '', equity: '', benefits: '', reportingTo: '' })
  const [interviewNotes, setInterviewNotes] = useState('')

  /* ─── Helpers ─── */
  const addActivity = useCallback((action: string, details: string) => {
    setActivities(prev => [{ id: Date.now().toString(), action, timestamp: new Date().toISOString(), details }, ...prev.slice(0, 49)])
  }, [])

  const showStatus = useCallback((type: StatusMsg['type'], text: string) => {
    setStatusMessage({ type, text })
    setTimeout(() => setStatusMessage(null), 6000)
  }, [])

  const pipelineCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    STAGES.forEach(s => { counts[s] = candidates.filter(c => c.stage === s).length })
    return counts
  }, [candidates])

  /* ─── Agent: Source Candidates ─── */
  const handleSourceCandidates = useCallback(async () => {
    if (!selectedRole) return
    setLoadingAgent('sourcing')
    try {
      const message = `Search for candidates matching this job role:\n\nTitle: ${selectedRole.title}\nDepartment: ${selectedRole.department}\nDescription: ${selectedRole.description}\nRequired Skills: ${selectedRole.skills.join(', ')}\nExperience: ${selectedRole.experienceRange}\nSalary Range: $${selectedRole.salaryMin.toLocaleString()} - $${selectedRole.salaryMax.toLocaleString()}\n\nFind 5-10 qualified candidates with relevant experience and skills.`
      const result = await callAIAgent(message, AGENT_IDS.sourcing)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        const rawCandidates = Array.isArray(parsed?.candidates) ? parsed.candidates : []
        const newCandidates: Candidate[] = rawCandidates.map((c: any, i: number) => ({
          id: `cand-${Date.now()}-${i}`,
          name: c.name || 'Unknown',
          currentTitle: c.current_title || '',
          company: c.company || '',
          location: c.location || '',
          skills: Array.isArray(c.skills) ? c.skills : [],
          experienceYears: Number(c.experience_years) || 0,
          profileSummary: c.profile_summary || '',
          sourcePlatform: c.source_platform || '',
          profileUrl: c.profile_url || '',
          contactInfo: c.contact_info || '',
          stage: 'sourced' as const,
          roleId: selectedRole.id,
        }))
        setCandidates(prev => [...prev, ...newCandidates])
        addActivity('Sourced Candidates', `${newCandidates.length} candidates found for ${selectedRole.title}`)
        showStatus('success', `${newCandidates.length} candidates sourced for ${selectedRole.title}`)
      } else {
        showStatus('error', result.error || 'Failed to source candidates')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Sourcing failed')
    }
    setLoadingAgent(null)
  }, [selectedRole, addActivity, showStatus])

  /* ─── Agent: Match & Rank ─── */
  const handleMatchRank = useCallback(async () => {
    if (!selectedRole) { showStatus('info', 'Select a role first'); return }
    const sourcedCands = candidates.filter(c => c.roleId === selectedRole.id && c.stage === 'sourced')
    if (sourcedCands.length === 0) { showStatus('info', 'No sourced candidates to match'); return }
    setLoadingAgent('matching')
    try {
      const candsDesc = sourcedCands.map(c => `- ${c.name}: ${c.currentTitle} at ${c.company}, Skills: ${c.skills.join(', ')}, Exp: ${c.experienceYears}yrs`).join('\n')
      const message = `Match and rank these candidates against the job description:\n\nJob: ${selectedRole.title}\nDescription: ${selectedRole.description}\nRequired Skills: ${selectedRole.skills.join(', ')}\nExperience: ${selectedRole.experienceRange}\n\nCandidates:\n${candsDesc}\n\nProvide compatibility scores, skill match percentages, skill gaps, strengths, and AI reasoning for each.`
      const result = await callAIAgent(message, AGENT_IDS.matching)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        const ranked = Array.isArray(parsed?.ranked_candidates) ? parsed.ranked_candidates : []
        setCandidates(prev => prev.map(c => {
          if (c.roleId !== selectedRole.id || c.stage !== 'sourced') return c
          const match = ranked.find((r: any) => r.name && c.name && r.name.toLowerCase().includes(c.name.toLowerCase().split(' ')[0]))
          if (match) {
            return {
              ...c, stage: 'matched' as const,
              compatibilityScore: Number(match.compatibility_score) || 0,
              skillMatchPercentage: Number(match.skill_match_percentage) || 0,
              skillGaps: Array.isArray(match.skill_gaps) ? match.skill_gaps : [],
              strengths: Array.isArray(match.strengths) ? match.strengths : [],
              aiReasoning: match.ai_reasoning || '',
              rank: Number(match.rank) || 0,
            }
          }
          return { ...c, stage: 'matched' as const, compatibilityScore: 50 }
        }))
        addActivity('Matched Candidates', `${ranked.length} candidates ranked for ${selectedRole.title}`)
        showStatus('success', `${ranked.length} candidates matched and ranked`)
      } else {
        showStatus('error', result.error || 'Matching failed')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Matching failed')
    }
    setLoadingAgent(null)
  }, [selectedRole, candidates, addActivity, showStatus])

  /* ─── Agent: Evaluate ─── */
  const handleSendAssessment = useCallback(async () => {
    if (!selectedRole) { showStatus('info', 'Select a role first'); return }
    const matchedCands = candidates.filter(c => c.roleId === selectedRole.id && c.stage === 'matched')
    if (matchedCands.length === 0) { showStatus('info', 'No matched candidates to evaluate'); return }
    setLoadingAgent('evaluation')
    try {
      for (const cand of matchedCands) {
        const message = `Generate a screening assessment for:\n\nCandidate: ${cand.name}\nRole: ${selectedRole.title}\nJob Description: ${selectedRole.description}\nRequired Skills: ${selectedRole.skills.join(', ')}\nExperience Required: ${selectedRole.experienceRange}\n\nGenerate 8-12 questions covering Technical, Behavioral, and Cultural Fit dimensions.`
        const result = await callAIAgent(message, AGENT_IDS.evaluation)
        if (result.success) {
          const parsed = parseLLMJson(result.response?.result)
          setCandidates(prev => prev.map(c => c.id === cand.id ? { ...c, stage: 'evaluated' as const, assessmentData: parsed } : c))
        }
      }
      addActivity('Assessments Sent', `Evaluations generated for ${matchedCands.length} candidates`)
      showStatus('success', `Assessments generated for ${matchedCands.length} candidates`)
    } catch (e: any) {
      showStatus('error', e.message || 'Evaluation failed')
    }
    setLoadingAgent(null)
  }, [selectedRole, candidates, addActivity, showStatus])

  /* ─── Agent: Schedule ─── */
  const handleScheduleInterview = useCallback(async () => {
    const cand = candidates.find(c => c.id === scheduleForm.candidateId)
    if (!cand) { showStatus('info', 'Please select a candidate'); return }
    const role = roles.find(r => r.id === cand.roleId)
    setLoadingAgent('scheduler')
    try {
      const message = `Schedule an interview for:\n\nCandidate: ${cand.name} (${cand.contactInfo})\nRole: ${role?.title || 'N/A'}\nPanelists: ${scheduleForm.panelistEmails}\nPreferred Date Range: ${scheduleForm.startDate} to ${scheduleForm.endDate}\nDuration: ${scheduleForm.duration} minutes\n\nPlease find available time slots, create a calendar event, and send invites.`
      const result = await callAIAgent(message, AGENT_IDS.scheduler)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        const scheduledList = Array.isArray(parsed?.scheduled_interviews) ? parsed.scheduled_interviews : []
        const newInterviews: Interview[] = scheduledList.length > 0 ? scheduledList.map((si: any, i: number) => ({
          id: `int-${Date.now()}-${i}`,
          candidateId: cand.id,
          candidateName: si.candidate_name || cand.name,
          roleTitle: role?.title || '',
          date: si.interview_date || scheduleForm.startDate,
          time: si.interview_time || '10:00 AM',
          duration: Number(si.duration_minutes) || Number(scheduleForm.duration),
          panelists: Array.isArray(si.panelists) ? si.panelists : scheduleForm.panelistEmails.split(',').map((e: string) => e.trim()),
          meetingLink: si.meeting_link || '',
          status: si.status || 'Confirmed',
        })) : [{
          id: `int-${Date.now()}`,
          candidateId: cand.id,
          candidateName: cand.name,
          roleTitle: role?.title || '',
          date: scheduleForm.startDate,
          time: '10:00 AM',
          duration: Number(scheduleForm.duration),
          panelists: scheduleForm.panelistEmails.split(',').map((e: string) => e.trim()),
          meetingLink: '',
          status: 'Confirmed',
        }]
        setInterviews(prev => [...prev, ...newInterviews])
        setCandidates(prev => prev.map(c => c.id === cand.id ? { ...c, stage: 'scheduled' as const } : c))
        addActivity('Interview Scheduled', `Interview scheduled for ${cand.name}`)
        showStatus('success', `Interview scheduled for ${cand.name}`)
        setScheduleForm({ candidateId: '', panelistEmails: '', startDate: '', endDate: '', duration: '60' })
      } else {
        showStatus('error', result.error || 'Scheduling failed')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Scheduling failed')
    }
    setLoadingAgent(null)
  }, [scheduleForm, candidates, roles, addActivity, showStatus])

  /* ─── Agent: Analyze Interview ─── */
  const handleAnalyzeInterview = useCallback(async (interviewId: string, notes: string) => {
    const interview = interviews.find(i => i.id === interviewId)
    if (!interview) return
    setLoadingAgent('analysis')
    try {
      const message = `Analyze this interview and provide a structured evaluation report:\n\nCandidate: ${interview.candidateName}\nRole: ${interview.roleTitle}\nInterview Notes/Transcript:\n${notes}\n\nScore across: Technical Skills, Problem-Solving, Communication, Leadership, Cultural Fit (1-10 each). Identify strengths, red flags, and provide a hire/no-hire/maybe recommendation.`
      const result = await callAIAgent(message, AGENT_IDS.analysis)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        setInterviews(prev => prev.map(i => i.id === interviewId ? { ...i, notes, analysisReport: parsed } : i))
        setCandidates(prev => prev.map(c => c.id === interview.candidateId ? { ...c, stage: 'interviewed' as const, interviewData: parsed } : c))
        addActivity('Interview Analyzed', `Analysis completed for ${interview.candidateName}`)
        showStatus('success', `Interview analysis complete for ${interview.candidateName}`)
      } else {
        showStatus('error', result.error || 'Analysis failed')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Analysis failed')
    }
    setLoadingAgent(null)
  }, [interviews, addActivity, showStatus])

  /* ─── Agent: Negotiate ─── */
  const handleNegotiate = useCallback(async (candidate: Candidate) => {
    setLoadingAgent('negotiation')
    try {
      const role = roles.find(r => r.id === candidate.roleId)
      const message = `Manage compensation negotiation for:\n\nCandidate: ${candidate.name}\nRole: ${role?.title || 'N/A'}\nBudget Range: $${negoForm.budgetMin} - $${negoForm.budgetMax}\nCandidate Expected Salary: $${negoForm.candidateExpected}\nAdditional Notes: ${negoForm.notes}\nRole Salary Band: $${role?.salaryMin?.toLocaleString() || 'N/A'} - $${role?.salaryMax?.toLocaleString() || 'N/A'}\n\nProvide a counter-offer suggestion with market benchmark justification.`
      const result = await callAIAgent(message, AGENT_IDS.negotiation)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        setCandidates(prev => prev.map(c => c.id === candidate.id ? { ...c, negotiationData: parsed } : c))
        setSelectedCandidate(prev => prev && prev.id === candidate.id ? { ...prev, negotiationData: parsed } : prev)
        const entry: NegotiationEntry = { type: 'agent', message: parsed?.negotiation_advice || 'Negotiation analysis complete', data: parsed, timestamp: new Date().toISOString() }
        setNegotiations(prev => ({ ...prev, [candidate.id]: [...(prev[candidate.id] || []), entry] }))
        addActivity('Negotiation', `Compensation analysis for ${candidate.name}`)
        showStatus('success', `Negotiation analysis complete for ${candidate.name}`)
      } else {
        showStatus('error', result.error || 'Negotiation failed')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Negotiation failed')
    }
    setLoadingAgent(null)
  }, [roles, negoForm, addActivity, showStatus])

  /* ─── Agent: Offer Letter ─── */
  const handleGenerateOffer = useCallback(async (candidate: Candidate) => {
    setLoadingAgent('offerLetter')
    try {
      const role = roles.find(r => r.id === candidate.roleId)
      const message = `Draft an offer letter for:\n\nCandidate: ${candidate.name}\nRole: ${role?.title || 'N/A'}\nDepartment: ${role?.department || 'N/A'}\nStart Date: ${offerForm.startDate}\nBase Salary: $${offerForm.finalSalary}\nBonus Structure: ${offerForm.bonus}\nEquity: ${offerForm.equity}\nBenefits: ${offerForm.benefits}\nReporting To: ${offerForm.reportingTo}\n\nDraft a professional, personalized offer letter ready for PDF generation.`
      const result = await callAIAgent(message, AGENT_IDS.offerLetter)
      if (result.success) {
        const parsed = parseLLMJson(result.response?.result)
        const artifactFiles = result.module_outputs?.artifact_files
        const pdfUrl = Array.isArray(artifactFiles) && artifactFiles.length > 0 ? artifactFiles[0].file_url : null
        const offerData = { ...parsed, pdfUrl }
        setCandidates(prev => prev.map(c => c.id === candidate.id ? { ...c, stage: 'offered' as const, offerData } : c))
        setSelectedCandidate(prev => prev && prev.id === candidate.id ? { ...prev, stage: 'offered' as const, offerData } : prev)
        addActivity('Offer Generated', `Offer letter created for ${candidate.name}`)
        showStatus('success', `Offer letter generated for ${candidate.name}`)
      } else {
        showStatus('error', result.error || 'Offer generation failed')
      }
    } catch (e: any) {
      showStatus('error', e.message || 'Offer generation failed')
    }
    setLoadingAgent(null)
  }, [roles, offerForm, addActivity, showStatus])

  /* ─── Save Role ─── */
  const handleSaveRole = useCallback(() => {
    const newRole: JobRole = {
      id: `role-${Date.now()}`,
      title: roleForm.title,
      department: roleForm.department,
      description: roleForm.description,
      skills: roleForm.skillsInput.split(',').map(s => s.trim()).filter(Boolean),
      experienceRange: roleForm.experienceRange,
      salaryMin: Number(roleForm.salaryMin) || 0,
      salaryMax: Number(roleForm.salaryMax) || 0,
      status: 'active',
      createdAt: new Date().toISOString(),
    }
    setRoles(prev => [...prev, newRole])
    setSelectedRole(newRole)
    setShowRoleForm(false)
    setRoleForm({ title: '', department: '', description: '', skillsInput: '', experienceRange: '', salaryMin: '', salaryMax: '' })
    addActivity('Role Created', `New role: ${newRole.title}`)
    showStatus('success', `Role "${newRole.title}" created`)
  }, [roleForm, addActivity, showStatus])

  const filteredCandidates = useMemo(() => {
    if (roleFilter === 'all') return candidates
    return candidates.filter(c => c.roleId === roleFilter)
  }, [candidates, roleFilter])

  const candidatesForScheduling = useMemo(() => candidates.filter(c => c.stage === 'evaluated'), [candidates])

  /* ═══════ RENDER DASHBOARD ═══════ */
  const renderDashboard = () => {
    const metrics = [
      { label: 'Open Roles', value: roles.filter(r => r.status === 'active').length, icon: FiBriefcase, color: 'hsl(197,37%,24%)' },
      { label: 'Active Candidates', value: candidates.length, icon: FiUsers, color: 'hsl(173,58%,39%)' },
      { label: 'Interviews Scheduled', value: interviews.filter(i => i.status === 'Confirmed' || i.status === 'Pending').length, icon: FiCalendar, color: 'hsl(43,74%,66%)' },
      { label: 'Offers Pending', value: candidates.filter(c => c.stage === 'offered').length, icon: FiMail, color: 'hsl(12,76%,61%)' },
    ]
    const totalPipeline = Math.max(Object.values(pipelineCounts).reduce((a, b) => a + b, 0), 1)

    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Recruitment pipeline overview</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {metrics.map(m => (
            <div key={m.label} className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6 flex items-center gap-4">
              <div className="w-12 h-12 rounded-xl flex items-center justify-center" style={{ backgroundColor: `${m.color}15` }}>
                <m.icon className="w-6 h-6" style={{ color: m.color }} />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">{m.label}</p>
                <p className="text-2xl font-semibold tracking-tight">{m.value}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4">Hiring Pipeline</h2>
          <div className="flex items-center gap-1 h-10 rounded-lg overflow-hidden bg-muted">
            {STAGES.map(stage => {
              const count = pipelineCounts[stage] || 0
              const pct = (count / totalPipeline) * 100
              if (count === 0) return null
              return (
                <div key={stage} className="h-full flex items-center justify-center text-xs font-medium text-white transition-all" style={{ width: `${Math.max(pct, 8)}%`, backgroundColor: STAGE_COLORS[stage] }}>
                  {STAGE_LABELS[stage]} ({count})
                </div>
              )
            })}
            {candidates.length === 0 && (
              <div className="h-full w-full flex items-center justify-center text-xs text-muted-foreground">
                No candidates in pipeline yet
              </div>
            )}
          </div>
          <div className="flex gap-4 mt-3 flex-wrap">
            {STAGES.map(stage => (
              <div key={stage} className="flex items-center gap-2 text-xs text-muted-foreground">
                <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: STAGE_COLORS[stage] }} />
                {STAGE_LABELS[stage]}
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6">
            <h2 className="text-lg font-semibold mb-4">Recent Activity</h2>
            {activities.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <FiClock className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No activity yet. Create a role to get started.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto">
                {activities.slice(0, 10).map(a => (
                  <div key={a.id} className="flex items-start gap-3 text-sm">
                    <div className="w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0" />
                    <div>
                      <span className="font-medium">{a.action}</span>
                      <span className="text-muted-foreground ml-1">- {a.details}</span>
                      <p className="text-xs text-muted-foreground">{new Date(a.timestamp).toLocaleString()}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6">
            <h2 className="text-lg font-semibold mb-4">Upcoming Interviews</h2>
            {interviews.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <FiCalendar className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No interviews scheduled yet.</p>
              </div>
            ) : (
              <div className="space-y-3 max-h-64 overflow-y-auto">
                {interviews.map(iv => (
                  <div key={iv.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40">
                    <div>
                      <p className="font-medium text-sm">{iv.candidateName}</p>
                      <p className="text-xs text-muted-foreground">{iv.roleTitle}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">{iv.date}</p>
                      <p className="text-xs text-muted-foreground">{iv.time} ({iv.duration}min)</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  /* ═══════ RENDER JOB ROLES ═══════ */
  const renderRoles = () => {
    const sourcedForRole = selectedRole ? candidates.filter(c => c.roleId === selectedRole.id && c.stage === 'sourced') : []

    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Job Roles</h1>
            <p className="text-muted-foreground mt-1">Create and manage open positions</p>
          </div>
          <Button onClick={() => { setShowRoleForm(true); setSelectedRole(null) }} className="gap-2">
            <FiPlus className="w-4 h-4" /> New Role
          </Button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="space-y-3">
            {roles.length === 0 && !showRoleForm ? (
              <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-8 text-center">
                <FiFileText className="w-10 h-10 mx-auto mb-3 text-muted-foreground opacity-40" />
                <p className="text-muted-foreground text-sm">No roles created yet.</p>
                <Button variant="outline" className="mt-4" onClick={() => setShowRoleForm(true)}>
                  <FiPlus className="w-4 h-4 mr-2" /> Create First Role
                </Button>
              </div>
            ) : (
              roles.map(role => (
                <div key={role.id} onClick={() => { setSelectedRole(role); setShowRoleForm(false) }} className={`bg-white/75 backdrop-blur-md border shadow-sm rounded-xl p-4 cursor-pointer transition-all hover:shadow-md ${selectedRole?.id === role.id ? 'border-primary ring-1 ring-primary/20' : 'border-white/20'}`}>
                  <div className="flex items-center justify-between mb-1">
                    <h3 className="font-medium text-sm">{role.title}</h3>
                    <Badge variant={role.status === 'active' ? 'default' : 'secondary'} className="text-xs capitalize">{role.status}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">{role.department}</p>
                  <div className="flex gap-1 mt-2 flex-wrap">
                    {role.skills.slice(0, 3).map(s => (
                      <span key={s} className="text-xs px-2 py-0.5 rounded-full bg-muted">{s}</span>
                    ))}
                    {role.skills.length > 3 && <span className="text-xs text-muted-foreground">+{role.skills.length - 3}</span>}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-2">
            {showRoleForm ? (
              <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6 space-y-5">
                <h2 className="text-lg font-semibold">Create New Role</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-sm font-medium mb-1 block">Title</label>
                    <Input value={roleForm.title} onChange={e => setRoleForm(p => ({ ...p, title: e.target.value }))} placeholder="e.g. Senior Frontend Engineer" />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">Department</label>
                    <Input value={roleForm.department} onChange={e => setRoleForm(p => ({ ...p, department: e.target.value }))} placeholder="e.g. Engineering" />
                  </div>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Job Description</label>
                  <Textarea value={roleForm.description} onChange={e => setRoleForm(p => ({ ...p, description: e.target.value }))} placeholder="Describe the role responsibilities, qualifications..." rows={5} />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1 block">Skills (comma-separated)</label>
                  <Input value={roleForm.skillsInput} onChange={e => setRoleForm(p => ({ ...p, skillsInput: e.target.value }))} placeholder="React, TypeScript, Node.js, AWS" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-sm font-medium mb-1 block">Experience Range</label>
                    <Input value={roleForm.experienceRange} onChange={e => setRoleForm(p => ({ ...p, experienceRange: e.target.value }))} placeholder="3-5 years" />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">Salary Min ($)</label>
                    <Input type="number" value={roleForm.salaryMin} onChange={e => setRoleForm(p => ({ ...p, salaryMin: e.target.value }))} placeholder="80000" />
                  </div>
                  <div>
                    <label className="text-sm font-medium mb-1 block">Salary Max ($)</label>
                    <Input type="number" value={roleForm.salaryMax} onChange={e => setRoleForm(p => ({ ...p, salaryMax: e.target.value }))} placeholder="120000" />
                  </div>
                </div>
                <div className="flex gap-3">
                  <Button onClick={handleSaveRole} disabled={!roleForm.title || !roleForm.description}>
                    <FiCheck className="w-4 h-4 mr-2" /> Save Role
                  </Button>
                  <Button variant="outline" onClick={() => setShowRoleForm(false)}>Cancel</Button>
                </div>
              </div>
            ) : selectedRole ? (
              <div className="space-y-5">
                <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-xl font-semibold">{selectedRole.title}</h2>
                      <p className="text-sm text-muted-foreground">{selectedRole.department} | {selectedRole.experienceRange} | ${selectedRole.salaryMin.toLocaleString()} - ${selectedRole.salaryMax.toLocaleString()}</p>
                    </div>
                    <Badge variant="default" className="capitalize">{selectedRole.status}</Badge>
                  </div>
                  <p className="text-sm leading-relaxed mb-4">{selectedRole.description}</p>
                  <div className="flex gap-2 flex-wrap mb-5">
                    {selectedRole.skills.map(s => (
                      <span key={s} className="text-xs px-3 py-1 rounded-full bg-muted font-medium">{s}</span>
                    ))}
                  </div>
                  <Button onClick={handleSourceCandidates} disabled={loadingAgent === 'sourcing'} className="gap-2">
                    {loadingAgent === 'sourcing' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiSearch className="w-4 h-4" />}
                    {loadingAgent === 'sourcing' ? 'Searching platforms...' : 'Source Candidates'}
                  </Button>
                </div>

                {loadingAgent === 'sourcing' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {[1, 2, 3, 4].map(i => (
                      <div key={i} className="bg-white/75 backdrop-blur-md border border-white/20 rounded-xl p-5 space-y-3">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-4 w-1/2" />
                        <Skeleton className="h-3 w-full" />
                        <div className="flex gap-2"><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-16" /><Skeleton className="h-5 w-16" /></div>
                      </div>
                    ))}
                  </div>
                )}

                {sourcedForRole.length > 0 && (
                  <div>
                    <h3 className="text-md font-semibold mb-3">Sourced Candidates ({sourcedForRole.length})</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {sourcedForRole.map(c => (
                        <div key={c.id} className="bg-white/75 backdrop-blur-md border border-white/20 shadow-sm rounded-xl p-5 hover:shadow-md transition-shadow">
                          <div className="flex items-start justify-between mb-2">
                            <div>
                              <h4 className="font-medium">{c.name}</h4>
                              <p className="text-sm text-muted-foreground">{c.currentTitle} at {c.company}</p>
                            </div>
                            <Badge variant="secondary" className="text-xs">{c.sourcePlatform}</Badge>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground mb-2">
                            <FiMapPin className="w-3 h-3" /> {c.location}
                            <span className="mx-1">|</span>
                            <FiClock className="w-3 h-3" /> {c.experienceYears} yrs
                          </div>
                          <p className="text-xs text-muted-foreground mb-3 line-clamp-2">{c.profileSummary}</p>
                          <div className="flex gap-1 flex-wrap">
                            {c.skills.slice(0, 4).map(s => (
                              <span key={s} className="text-xs px-2 py-0.5 rounded-full bg-accent">{s}</span>
                            ))}
                          </div>
                          {c.profileUrl && (
                            <a href={c.profileUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary mt-3 hover:underline">
                              <FiExternalLink className="w-3 h-3" /> View Profile
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-12 text-center">
                <FiFileText className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-40" />
                <p className="text-muted-foreground">Select a role or create a new one</p>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  /* ═══════ RENDER CANDIDATES ═══════ */
  const renderCandidates = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Candidate Pipeline</h1>
          <p className="text-muted-foreground mt-1">Track candidates across hiring stages</p>
        </div>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} className="text-sm border rounded-lg px-3 py-2 bg-white/75">
          <option value="all">All Roles</option>
          {roles.map(r => <option key={r.id} value={r.id}>{r.title}</option>)}
        </select>
      </div>

      <div className="flex gap-3 flex-wrap">
        <Button variant="outline" onClick={handleMatchRank} disabled={loadingAgent === 'matching'} className="gap-2">
          {loadingAgent === 'matching' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiBarChart2 className="w-4 h-4" />}
          {loadingAgent === 'matching' ? 'Ranking...' : 'Match & Rank Sourced'}
        </Button>
        <Button variant="outline" onClick={handleSendAssessment} disabled={loadingAgent === 'evaluation'} className="gap-2">
          {loadingAgent === 'evaluation' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiSend className="w-4 h-4" />}
          {loadingAgent === 'evaluation' ? 'Generating...' : 'Send Assessment to Matched'}
        </Button>
      </div>

      {candidates.length === 0 ? (
        <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-12 text-center">
          <FiUsers className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-40" />
          <p className="text-muted-foreground">No candidates in pipeline yet. Source candidates from the Job Roles screen.</p>
        </div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map(stage => {
            const stageCands = filteredCandidates.filter(c => c.stage === stage)
            return (
              <div key={stage} className="min-w-[260px] w-[260px] shrink-0">
                <div className="flex items-center gap-2 mb-3 px-1">
                  <div className="w-3 h-3 rounded-full" style={{ backgroundColor: STAGE_COLORS[stage] }} />
                  <h3 className="text-sm font-semibold">{STAGE_LABELS[stage]}</h3>
                  <span className="text-xs text-muted-foreground bg-muted px-2 py-0.5 rounded-full">{stageCands.length}</span>
                </div>
                <div className="space-y-3">
                  {stageCands.map(c => (
                    <div key={c.id} onClick={() => { setSelectedCandidate(c); setShowCandidateDetail(true); setDetailTab('match') }} className="bg-white/75 backdrop-blur-md border border-white/20 shadow-sm rounded-xl p-4 cursor-pointer hover:shadow-md transition-shadow">
                      <div className="flex items-center justify-between mb-1">
                        <h4 className="font-medium text-sm truncate">{c.name}</h4>
                        {c.compatibilityScore != null && <ScoreGauge score={c.compatibilityScore} size={36} />}
                      </div>
                      <p className="text-xs text-muted-foreground truncate">{c.currentTitle}</p>
                      <p className="text-xs text-muted-foreground truncate">{c.company}</p>
                      <div className="flex gap-1 mt-2 flex-wrap">
                        {c.skills.slice(0, 2).map(s => <span key={s} className="text-xs px-1.5 py-0.5 rounded bg-accent">{s}</span>)}
                      </div>
                    </div>
                  ))}
                  {stageCands.length === 0 && (
                    <div className="text-center py-6 text-xs text-muted-foreground border border-dashed rounded-xl">
                      No candidates
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

  /* ═══════ RENDER CANDIDATE DETAIL MODAL ═══════ */
  const renderCandidateDetail = () => {
    if (!selectedCandidate || !showCandidateDetail) return null
    const c = selectedCandidate
    const role = roles.find(r => r.id === c.roleId)
    const negoHistory = negotiations[c.id] || []
    const tabs = [
      { id: 'match', label: 'Match Analysis', icon: FiTarget },
      { id: 'assessment', label: 'Assessment', icon: FiEdit },
      { id: 'interview', label: 'Interview', icon: FiBarChart2 },
      { id: 'negotiation', label: 'Negotiation', icon: FiDollarSign },
      { id: 'offer', label: 'Offer', icon: FiMail },
    ]

    return (
      <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-start justify-center overflow-y-auto p-4">
        <div className="bg-white rounded-xl shadow-xl w-full max-w-4xl my-8 overflow-hidden">
          <div className="bg-gradient-to-r from-[hsl(222,47%,11%)] to-[hsl(222,47%,20%)] text-white p-6">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-xl bg-white/20 flex items-center justify-center text-xl font-bold">{c.name.charAt(0)}</div>
                <div>
                  <h2 className="text-xl font-semibold">{c.name}</h2>
                  <p className="text-sm opacity-90">{c.currentTitle} at {c.company}</p>
                  <div className="flex items-center gap-3 mt-1 text-xs opacity-75">
                    <span className="flex items-center gap-1"><FiMapPin className="w-3 h-3" />{c.location}</span>
                    <span className="flex items-center gap-1"><FiClock className="w-3 h-3" />{c.experienceYears} yrs exp</span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-3">
                {c.compatibilityScore != null && (
                  <div className="bg-white/20 rounded-lg px-3 py-1.5 text-center">
                    <p className="text-xs opacity-75">Score</p>
                    <p className="text-lg font-bold">{c.compatibilityScore}</p>
                  </div>
                )}
                <Badge className="bg-white/20 text-white border-0 capitalize">{c.stage}</Badge>
                <button onClick={() => setShowCandidateDetail(false)} className="p-1 rounded hover:bg-white/10"><FiX className="w-5 h-5" /></button>
              </div>
            </div>
          </div>

          <div className="flex border-b overflow-x-auto">
            {tabs.map(t => (
              <button key={t.id} onClick={() => setDetailTab(t.id)} className={`flex items-center gap-2 px-5 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${detailTab === t.id ? 'border-primary text-primary' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                <t.icon className="w-4 h-4" /> {t.label}
              </button>
            ))}
          </div>

          <div className="p-6 max-h-[60vh] overflow-y-auto">
            {detailTab === 'match' && (
              <div className="space-y-5">
                {c.compatibilityScore != null ? (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-muted/40 rounded-xl p-4 text-center">
                        <p className="text-sm text-muted-foreground mb-1">Compatibility</p>
                        <ScoreGauge score={c.compatibilityScore || 0} size={64} />
                      </div>
                      <div className="bg-muted/40 rounded-xl p-4 text-center">
                        <p className="text-sm text-muted-foreground mb-1">Skill Match</p>
                        <ScoreGauge score={c.skillMatchPercentage || 0} size={64} />
                      </div>
                    </div>
                    {Array.isArray(c.strengths) && c.strengths.length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2 flex items-center gap-2"><FiStar className="w-4 h-4" style={{ color: 'hsl(43,74%,66%)' }} /> Strengths</h4>
                        <div className="flex flex-wrap gap-2">{c.strengths.map((s, i) => <Badge key={i} variant="secondary">{s}</Badge>)}</div>
                      </div>
                    )}
                    {Array.isArray(c.skillGaps) && c.skillGaps.length > 0 && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2 flex items-center gap-2"><FiAlertCircle className="w-4 h-4 text-destructive" /> Skill Gaps</h4>
                        <div className="flex flex-wrap gap-2">{c.skillGaps.map((s, i) => <Badge key={i} variant="outline" className="border-destructive/30 text-destructive">{s}</Badge>)}</div>
                      </div>
                    )}
                    {c.aiReasoning && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2">AI Reasoning</h4>
                        <p className="text-sm text-muted-foreground leading-relaxed bg-muted/30 p-4 rounded-lg">{c.aiReasoning}</p>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <FiTarget className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">No match analysis yet. Run Match & Rank from the Candidates screen.</p>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'assessment' && (
              <div className="space-y-5">
                {c.assessmentData ? (
                  <>
                    <div className="flex items-center gap-3 mb-2">
                      <Badge>{c.assessmentData.assessment?.difficulty_level || 'Standard'}</Badge>
                      <span className="text-sm text-muted-foreground">Evaluation for {c.assessmentData.role_title || role?.title}</span>
                    </div>
                    {Array.isArray(c.assessmentData.assessment?.evaluation_criteria) && (
                      <div>
                        <h4 className="text-sm font-semibold mb-2">Evaluation Criteria</h4>
                        <div className="flex flex-wrap gap-2">{c.assessmentData.assessment.evaluation_criteria.map((cr: string, i: number) => <Badge key={i} variant="outline">{cr}</Badge>)}</div>
                      </div>
                    )}
                    {Array.isArray(c.assessmentData.assessment?.questions) && (
                      <div className="space-y-4">
                        <h4 className="text-sm font-semibold">Questions ({c.assessmentData.assessment.questions.length})</h4>
                        {c.assessmentData.assessment.questions.map((q: any, i: number) => (
                          <div key={i} className="bg-muted/30 rounded-xl p-4">
                            <div className="flex items-center gap-2 mb-2">
                              <Badge variant="secondary" className="text-xs">{q.category}</Badge>
                              <span className="text-xs text-muted-foreground">Q{q.question_id || i + 1}</span>
                            </div>
                            <p className="text-sm font-medium mb-2">{q.question_text}</p>
                            <details className="text-xs">
                              <summary className="text-muted-foreground cursor-pointer hover:text-foreground">Expected Answer Guide</summary>
                              <p className="mt-2 text-muted-foreground leading-relaxed">{q.expected_answer_guide}</p>
                            </details>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <FiEdit className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="text-sm">No assessment yet. Run Send Assessment from the Candidates screen.</p>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'interview' && (
              <div className="space-y-5">
                <div>
                  <label className="text-sm font-medium mb-2 block">Interview Notes / Transcript</label>
                  <Textarea value={interviewNotes} onChange={e => setInterviewNotes(e.target.value)} placeholder="Paste interview notes or transcript here..." rows={6} />
                </div>
                <Button onClick={() => {
                  const interview = interviews.find(i => i.candidateId === c.id)
                  if (interview) {
                    handleAnalyzeInterview(interview.id, interviewNotes)
                  } else {
                    const tempId = `int-temp-${c.id}`
                    const newInterview: Interview = { id: tempId, candidateId: c.id, candidateName: c.name, roleTitle: role?.title || '', date: '', time: '', duration: 0, panelists: [], meetingLink: '', status: 'Completed' }
                    setInterviews(prev => [...prev, newInterview])
                    setTimeout(() => handleAnalyzeInterview(tempId, interviewNotes), 100)
                  }
                }} disabled={loadingAgent === 'analysis' || !interviewNotes.trim()} className="gap-2">
                  {loadingAgent === 'analysis' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiBarChart2 className="w-4 h-4" />}
                  {loadingAgent === 'analysis' ? 'Analyzing...' : 'Analyze Interview'}
                </Button>

                {loadingAgent === 'analysis' && (
                  <div className="space-y-3"><Skeleton className="h-6 w-1/3" /><Skeleton className="h-20 w-full" /><Skeleton className="h-16 w-full" /></div>
                )}

                {c.interviewData && (
                  <div className="space-y-4 border-t pt-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-lg font-semibold">Analysis Report</h4>
                      <div className="flex items-center gap-3">
                        <ScoreGauge score={Number(c.interviewData.overall_score) * 10 || 0} size={48} />
                        <Badge className={`${c.interviewData.recommendation?.toLowerCase().includes('hire') && !c.interviewData.recommendation?.toLowerCase().includes('no') ? 'bg-[hsl(173,58%,39%)]' : c.interviewData.recommendation?.toLowerCase().includes('no') ? 'bg-destructive' : 'bg-[hsl(43,74%,66%)]'} text-white border-0`}>
                          {c.interviewData.recommendation || 'Pending'}
                        </Badge>
                      </div>
                    </div>

                    {Array.isArray(c.interviewData.competency_scores) && (
                      <div>
                        <h5 className="text-sm font-semibold mb-2">Competency Scores</h5>
                        <div className="space-y-2">
                          {c.interviewData.competency_scores.map((cs: any, i: number) => (
                            <div key={i} className="bg-muted/30 rounded-lg p-3">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-sm font-medium">{cs.competency}</span>
                                <span className="text-sm font-bold">{cs.score}/10</span>
                              </div>
                              <div className="h-2 bg-muted rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${(Number(cs.score) / 10) * 100}%`, backgroundColor: Number(cs.score) >= 7 ? 'hsl(173,58%,39%)' : Number(cs.score) >= 5 ? 'hsl(43,74%,66%)' : 'hsl(12,76%,61%)' }} />
                              </div>
                              <p className="text-xs text-muted-foreground mt-1">{cs.evidence}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-4">
                      {Array.isArray(c.interviewData.strengths) && c.interviewData.strengths.length > 0 && (
                        <div>
                          <h5 className="text-sm font-semibold mb-2 flex items-center gap-1"><FiStar className="w-4 h-4" style={{ color: 'hsl(173,58%,39%)' }} /> Strengths</h5>
                          <ul className="space-y-1">{c.interviewData.strengths.map((s: string, i: number) => <li key={i} className="text-sm text-muted-foreground flex items-start gap-2"><FiCheck className="w-3 h-3 mt-1 shrink-0" style={{ color: 'hsl(173,58%,39%)' }} />{s}</li>)}</ul>
                        </div>
                      )}
                      {Array.isArray(c.interviewData.red_flags) && c.interviewData.red_flags.length > 0 && (
                        <div>
                          <h5 className="text-sm font-semibold mb-2 flex items-center gap-1"><FiAlertCircle className="w-4 h-4 text-destructive" /> Red Flags</h5>
                          <ul className="space-y-1">{c.interviewData.red_flags.map((s: string, i: number) => <li key={i} className="text-sm text-muted-foreground flex items-start gap-2"><FiAlertCircle className="w-3 h-3 mt-1 text-destructive shrink-0" />{s}</li>)}</ul>
                        </div>
                      )}
                    </div>

                    {c.interviewData.detailed_analysis && (
                      <div>
                        <h5 className="text-sm font-semibold mb-2">Detailed Analysis</h5>
                        <p className="text-sm text-muted-foreground leading-relaxed bg-muted/30 p-4 rounded-lg">{c.interviewData.detailed_analysis}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {detailTab === 'negotiation' && (
              <div className="space-y-5">
                {!c.negotiationData && (
                  <div className="bg-muted/30 rounded-xl p-5 space-y-4">
                    <h4 className="text-sm font-semibold">Start Compensation Negotiation</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Budget Min ($)</label>
                        <Input type="number" value={negoForm.budgetMin} onChange={e => setNegoForm(p => ({ ...p, budgetMin: e.target.value }))} placeholder={String(role?.salaryMin || '')} />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Budget Max ($)</label>
                        <Input type="number" value={negoForm.budgetMax} onChange={e => setNegoForm(p => ({ ...p, budgetMax: e.target.value }))} placeholder={String(role?.salaryMax || '')} />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Candidate Expected ($)</label>
                        <Input type="number" value={negoForm.candidateExpected} onChange={e => setNegoForm(p => ({ ...p, candidateExpected: e.target.value }))} />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Notes</label>
                        <Input value={negoForm.notes} onChange={e => setNegoForm(p => ({ ...p, notes: e.target.value }))} placeholder="Additional context" />
                      </div>
                    </div>
                    <Button onClick={() => handleNegotiate(c)} disabled={loadingAgent === 'negotiation'} className="gap-2">
                      {loadingAgent === 'negotiation' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiDollarSign className="w-4 h-4" />}
                      {loadingAgent === 'negotiation' ? 'Analyzing...' : 'Start Negotiation'}
                    </Button>
                  </div>
                )}

                {loadingAgent === 'negotiation' && (
                  <div className="space-y-3"><Skeleton className="h-6 w-1/4" /><Skeleton className="h-24 w-full" /><Skeleton className="h-16 w-full" /></div>
                )}

                {c.negotiationData && (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-lg font-semibold">Negotiation Analysis</h4>
                      <Badge>{c.negotiationData.negotiation_status || 'In Progress'}</Badge>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="bg-muted/30 rounded-xl p-4">
                        <p className="text-xs text-muted-foreground mb-1">Current Offer</p>
                        <p className="text-xl font-bold">${Number(c.negotiationData.current_offer?.base_salary || 0).toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground mt-1">Bonus: {c.negotiationData.current_offer?.bonus}</p>
                        <p className="text-xs text-muted-foreground">Equity: {c.negotiationData.current_offer?.equity}</p>
                        <p className="text-xs text-muted-foreground mt-2">Total: {c.negotiationData.current_offer?.total_compensation}</p>
                      </div>
                      <div className="bg-muted/30 rounded-xl p-4">
                        <p className="text-xs text-muted-foreground mb-1">Candidate Expects</p>
                        <p className="text-xl font-bold">${Number(c.negotiationData.candidate_expectation?.requested_salary || 0).toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground mt-1">{c.negotiationData.candidate_expectation?.notes}</p>
                      </div>
                      <div className="rounded-xl p-4 border" style={{ backgroundColor: 'hsla(173,58%,39%,0.08)', borderColor: 'hsla(173,58%,39%,0.2)' }}>
                        <p className="text-xs text-muted-foreground mb-1">AI Recommendation</p>
                        <p className="text-xl font-bold" style={{ color: 'hsl(173,58%,39%)' }}>${Number(c.negotiationData.counter_offer_suggestion?.recommended_salary || 0).toLocaleString()}</p>
                        <p className="text-xs text-muted-foreground mt-1">{c.negotiationData.counter_offer_suggestion?.justification}</p>
                        <p className="text-xs text-muted-foreground mt-1">Benchmark: {c.negotiationData.counter_offer_suggestion?.market_benchmark}</p>
                      </div>
                    </div>

                    {c.negotiationData.negotiation_advice && (
                      <div className="bg-muted/30 rounded-xl p-4">
                        <h5 className="text-sm font-semibold mb-2">Negotiation Advice</h5>
                        <p className="text-sm text-muted-foreground leading-relaxed">{c.negotiationData.negotiation_advice}</p>
                      </div>
                    )}

                    {negoHistory.length > 0 && (
                      <div>
                        <h5 className="text-sm font-semibold mb-2">History</h5>
                        <div className="space-y-2">
                          {negoHistory.map((entry, i) => (
                            <div key={i} className={`p-3 rounded-lg text-sm ${entry.type === 'agent' ? 'bg-primary/5 border border-primary/10' : 'bg-muted/40'}`}>
                              <div className="flex items-center gap-2 mb-1">
                                <Badge variant="outline" className="text-xs">{entry.type === 'agent' ? 'AI Agent' : 'You'}</Badge>
                                <span className="text-xs text-muted-foreground">{new Date(entry.timestamp).toLocaleString()}</span>
                              </div>
                              <p className="text-muted-foreground">{entry.message}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {detailTab === 'offer' && (
              <div className="space-y-5">
                {!c.offerData ? (
                  <div className="bg-muted/30 rounded-xl p-5 space-y-4">
                    <h4 className="text-sm font-semibold">Generate Offer Letter</h4>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Start Date</label>
                        <Input type="date" value={offerForm.startDate} onChange={e => setOfferForm(p => ({ ...p, startDate: e.target.value }))} />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Final Salary ($)</label>
                        <Input type="number" value={offerForm.finalSalary} onChange={e => setOfferForm(p => ({ ...p, finalSalary: e.target.value }))} />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Bonus Structure</label>
                        <Input value={offerForm.bonus} onChange={e => setOfferForm(p => ({ ...p, bonus: e.target.value }))} placeholder="e.g. 15% annual" />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Equity</label>
                        <Input value={offerForm.equity} onChange={e => setOfferForm(p => ({ ...p, equity: e.target.value }))} placeholder="e.g. 0.05% vesting 4yrs" />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Benefits</label>
                        <Input value={offerForm.benefits} onChange={e => setOfferForm(p => ({ ...p, benefits: e.target.value }))} placeholder="Health, 401k, PTO" />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Reporting To</label>
                        <Input value={offerForm.reportingTo} onChange={e => setOfferForm(p => ({ ...p, reportingTo: e.target.value }))} placeholder="VP of Engineering" />
                      </div>
                    </div>
                    <Button onClick={() => handleGenerateOffer(c)} disabled={loadingAgent === 'offerLetter' || !offerForm.startDate || !offerForm.finalSalary} className="gap-2">
                      {loadingAgent === 'offerLetter' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiMail className="w-4 h-4" />}
                      {loadingAgent === 'offerLetter' ? 'Generating...' : 'Generate Offer Letter'}
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h4 className="text-lg font-semibold">Offer Letter</h4>
                      <Badge className="text-white border-0" style={{ backgroundColor: 'hsl(173,58%,39%)' }}>{c.offerData.status || 'Generated'}</Badge>
                    </div>

                    {c.offerData.offer_details && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {Object.entries(c.offerData.offer_details as Record<string, any>).map(([key, val]) => (
                          <div key={key} className="bg-muted/30 rounded-lg p-3">
                            <p className="text-xs text-muted-foreground capitalize">{key.replace(/_/g, ' ')}</p>
                            <p className="text-sm font-medium mt-0.5">{typeof val === 'number' ? `$${val.toLocaleString()}` : String(val || '')}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {c.offerData.letter_content && (
                      <div className="bg-white border rounded-xl p-6">
                        <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed">{c.offerData.letter_content}</pre>
                      </div>
                    )}

                    {c.offerData.pdfUrl && (
                      <a href={c.offerData.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity">
                        <FiDownload className="w-4 h-4" /> Download PDF
                      </a>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  /* ═══════ RENDER INTERVIEWS ═══════ */
  const renderInterviews = () => (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Interview Management</h1>
        <p className="text-muted-foreground mt-1">Schedule and track interviews</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6 space-y-4">
          <h2 className="text-lg font-semibold">Schedule Interview</h2>

          <div>
            <label className="text-sm font-medium mb-1 block">Candidate</label>
            <select value={scheduleForm.candidateId} onChange={e => setScheduleForm(p => ({ ...p, candidateId: e.target.value }))} className="w-full text-sm border rounded-lg px-3 py-2 bg-white">
              <option value="">Select a candidate</option>
              {candidatesForScheduling.map(c => <option key={c.id} value={c.id}>{c.name} - {roles.find(r => r.id === c.roleId)?.title || 'N/A'}</option>)}
            </select>
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">Panelist Emails (comma-separated)</label>
            <Input value={scheduleForm.panelistEmails} onChange={e => setScheduleForm(p => ({ ...p, panelistEmails: e.target.value }))} placeholder="john@company.com, jane@company.com" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-sm font-medium mb-1 block">Start Date</label>
              <Input type="date" value={scheduleForm.startDate} onChange={e => setScheduleForm(p => ({ ...p, startDate: e.target.value }))} />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">End Date</label>
              <Input type="date" value={scheduleForm.endDate} onChange={e => setScheduleForm(p => ({ ...p, endDate: e.target.value }))} />
            </div>
          </div>

          <div>
            <label className="text-sm font-medium mb-1 block">Duration</label>
            <select value={scheduleForm.duration} onChange={e => setScheduleForm(p => ({ ...p, duration: e.target.value }))} className="w-full text-sm border rounded-lg px-3 py-2 bg-white">
              <option value="30">30 minutes</option>
              <option value="45">45 minutes</option>
              <option value="60">60 minutes</option>
              <option value="90">90 minutes</option>
            </select>
          </div>

          <Button onClick={handleScheduleInterview} disabled={loadingAgent === 'scheduler' || !scheduleForm.candidateId} className="w-full gap-2">
            {loadingAgent === 'scheduler' ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiCalendar className="w-4 h-4" />}
            {loadingAgent === 'scheduler' ? 'Scheduling...' : 'Schedule Interview'}
          </Button>

          {loadingAgent === 'scheduler' && (
            <div className="space-y-2"><Skeleton className="h-4 w-3/4" /><Skeleton className="h-4 w-1/2" /></div>
          )}
        </div>

        <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4">Scheduled Interviews</h2>

          {interviews.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <FiCalendar className="w-10 h-10 mx-auto mb-3 opacity-40" />
              <p className="text-sm">No interviews scheduled yet.</p>
              <p className="text-xs mt-1">Evaluate candidates first, then schedule.</p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[500px] overflow-y-auto">
              {interviews.map(iv => (
                <div key={iv.id} className="border rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-sm">{iv.candidateName}</h4>
                      <p className="text-xs text-muted-foreground">{iv.roleTitle}</p>
                    </div>
                    <Badge variant={iv.status === 'Confirmed' ? 'default' : 'secondary'}>{iv.status}</Badge>
                  </div>

                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1"><FiCalendar className="w-3 h-3" />{iv.date}</span>
                    <span className="flex items-center gap-1"><FiClock className="w-3 h-3" />{iv.time}</span>
                    <span>{iv.duration}min</span>
                  </div>

                  {Array.isArray(iv.panelists) && iv.panelists.length > 0 && (
                    <div className="flex gap-1 flex-wrap">
                      {iv.panelists.map((p, i) => <Badge key={i} variant="outline" className="text-xs">{p}</Badge>)}
                    </div>
                  )}

                  {iv.meetingLink && (
                    <a href={iv.meetingLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs text-primary hover:underline">
                      <FiExternalLink className="w-3 h-3" /> Join Meeting
                    </a>
                  )}

                  {!iv.analysisReport && (
                    <div className="border-t pt-3 space-y-2">
                      <Textarea placeholder="Enter interview notes..." value={iv.notes || ''} onChange={e => setInterviews(prev => prev.map(i => i.id === iv.id ? { ...i, notes: e.target.value } : i))} rows={3} className="text-sm" />
                      <Button variant="outline" size="sm" onClick={() => handleAnalyzeInterview(iv.id, iv.notes || '')} disabled={loadingAgent === 'analysis' || !iv.notes?.trim()} className="gap-2">
                        {loadingAgent === 'analysis' ? <FiRefreshCw className="w-3 h-3 animate-spin" /> : <FiBarChart2 className="w-3 h-3" />}
                        Analyze
                      </Button>
                    </div>
                  )}

                  {iv.analysisReport && (
                    <div className="border-t pt-3">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-medium">Analysis Complete</span>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">Score: {iv.analysisReport.overall_score}/10</span>
                          <Badge className={`${iv.analysisReport.recommendation?.toLowerCase().includes('hire') && !iv.analysisReport.recommendation?.toLowerCase().includes('no') ? 'bg-[hsl(173,58%,39%)]' : 'bg-[hsl(43,74%,66%)]'} text-white border-0 text-xs`}>
                            {iv.analysisReport.recommendation}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )

  /* ═══════ RENDER OFFERS ═══════ */
  const renderOffers = () => {
    const offeredCandidates = candidates.filter(c => c.stage === 'offered' || c.offerData)
    const interviewedCandidates = candidates.filter(c => c.stage === 'interviewed')

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Offers</h1>
          <p className="text-muted-foreground mt-1">Manage negotiations and offer letters</p>
        </div>

        {offeredCandidates.length === 0 && interviewedCandidates.length === 0 ? (
          <div className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-12 text-center">
            <FiMail className="w-12 h-12 mx-auto mb-4 text-muted-foreground opacity-40" />
            <p className="text-muted-foreground">No offers or negotiations yet.</p>
            <p className="text-sm text-muted-foreground mt-1">Complete interviews and analysis first, then start negotiations from the candidate detail view.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {interviewedCandidates.map(c => {
              const role = roles.find(r => r.id === c.roleId)
              return (
                <div key={c.id} className="bg-white/75 backdrop-blur-md border border-white/20 shadow-md rounded-xl p-5">
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center font-semibold text-primary">{c.name.charAt(0)}</div>
                    <div>
                      <h3 className="font-medium text-sm">{c.name}</h3>
                      <p className="text-xs text-muted-foreground">{role?.title}</p>
                    </div>
                  </div>
                  <Badge variant="secondary" className="mb-3">Ready for Negotiation</Badge>
                  <Button variant="outline" size="sm" className="w-full gap-2" onClick={() => { setSelectedCandidate(c); setShowCandidateDetail(true); setDetailTab('negotiation') }}>
                    <FiDollarSign className="w-3 h-3" /> Start Negotiation
                  </Button>
                </div>
              )
            })}

            {offeredCandidates.map(c => {
              const role = roles.find(r => r.id === c.roleId)
              return (
                <div key={c.id} className="bg-white/75 backdrop-blur-md shadow-md rounded-xl p-5" style={{ borderWidth: 1, borderColor: 'hsla(173,58%,39%,0.2)' }}>
                  <div className="flex items-center gap-3 mb-3">
                    <div className="w-10 h-10 rounded-full flex items-center justify-center font-semibold" style={{ backgroundColor: 'hsla(173,58%,39%,0.1)', color: 'hsl(173,58%,39%)' }}>{c.name.charAt(0)}</div>
                    <div>
                      <h3 className="font-medium text-sm">{c.name}</h3>
                      <p className="text-xs text-muted-foreground">{role?.title}</p>
                    </div>
                  </div>
                  <Badge className="text-white border-0 mb-3" style={{ backgroundColor: 'hsl(173,58%,39%)' }}>Offer Sent</Badge>
                  {c.offerData?.offer_details && (
                    <p className="text-sm text-muted-foreground mb-3">${Number(c.offerData.offer_details.base_salary || 0).toLocaleString()} base</p>
                  )}
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1 gap-1" onClick={() => { setSelectedCandidate(c); setShowCandidateDetail(true); setDetailTab('offer') }}>
                      <FiFileText className="w-3 h-3" /> View
                    </Button>
                    {c.offerData?.pdfUrl && (
                      <a href={c.offerData.pdfUrl} target="_blank" rel="noopener noreferrer">
                        <Button variant="outline" size="sm" className="gap-1"><FiDownload className="w-3 h-3" /> PDF</Button>
                      </a>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  /* ─── Screen Router ─── */
  const renderScreen = () => {
    switch (activeScreen) {
      case 'dashboard': return renderDashboard()
      case 'roles': return renderRoles()
      case 'candidates': return renderCandidates()
      case 'interviews': return renderInterviews()
      case 'offers': return renderOffers()
      default: return renderDashboard()
    }
  }

  /* ═══════ MAIN LAYOUT ═══════ */
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: FiHome },
    { id: 'roles', label: 'Job Roles', icon: FiFileText },
    { id: 'candidates', label: 'Candidates', icon: FiUsers },
    { id: 'interviews', label: 'Interviews', icon: FiCalendar },
    { id: 'offers', label: 'Offers', icon: FiMail },
  ]

  return (
    <div className="flex h-screen overflow-hidden font-sans tracking-tight">
      <aside className="w-64 shrink-0 border-r flex flex-col" style={{ backgroundColor: 'hsl(210,40%,97%)', borderColor: 'hsl(214,32%,91%)' }}>
        <div className="p-6" style={{ borderBottom: '1px solid hsl(214,32%,91%)' }}>
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
              <FiBriefcase className="w-5 h-5 text-primary-foreground" />
            </div>
            <div>
              <h1 className="font-semibold text-sm tracking-tight">Recruitment AI</h1>
              <p className="text-xs text-muted-foreground">Hiring Platform</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(item => (
            <button key={item.id} onClick={() => setActiveScreen(item.id)} className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${activeScreen === item.id ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'}`}>
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="p-4" style={{ borderTop: '1px solid hsl(214,32%,91%)' }}>
          <div className="flex items-center gap-3 px-3 py-2">
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
              <FiUser className="w-4 h-4 text-primary" />
            </div>
            <div>
              <p className="text-xs font-medium">Recruiter</p>
              <p className="text-xs text-muted-foreground">Admin</p>
            </div>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto" style={{ background: 'linear-gradient(135deg, hsl(210,20%,97%) 0%, hsl(220,25%,95%) 35%, hsl(200,20%,96%) 70%, hsl(230,15%,97%) 100%)' }}>
        {statusMessage && (
          <div className={`px-6 py-3 text-sm font-medium flex items-center gap-2 ${statusMessage.type === 'success' ? 'bg-green-50 text-green-700' : statusMessage.type === 'error' ? 'bg-red-50 text-red-700' : 'bg-blue-50 text-blue-700'}`}>
            {statusMessage.type === 'success' && <FiCheck className="w-4 h-4" />}
            {statusMessage.type === 'error' && <FiAlertCircle className="w-4 h-4" />}
            {statusMessage.type === 'info' && <FiAlertCircle className="w-4 h-4" />}
            {statusMessage.text}
            <button onClick={() => setStatusMessage(null)} className="ml-auto p-1 hover:opacity-70"><FiX className="w-3 h-3" /></button>
          </div>
        )}

        <div className="p-8 max-w-7xl mx-auto">
          {renderScreen()}
        </div>
      </main>

      {renderCandidateDetail()}
    </div>
  )
}
