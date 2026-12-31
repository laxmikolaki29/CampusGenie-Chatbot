// ---------------------------------------------------------------------------
// Active College Services (4 Services):
//   1. Notice Board
//   2. Academic Calendar
//   3. Complaint Management
//   4. Library Services
// Plus shared event types retained for the separate top-level /events page.
// ---------------------------------------------------------------------------

export type NoticeCategory =
  | 'General'
  | 'Examination'
  | 'Academic'
  | 'Events'
  | 'Important Announcements';

export interface NoticeRecord {
  id: string;
  title: string;
  content: string;
  category: NoticeCategory;
  department_target: string;
  is_pinned: boolean;
  status: 'draft' | 'published' | 'unpublished';
  publish_at: string;
  expires_at: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export type AcademicEventCategory =
  | 'Examination'
  | 'Internal Assessment'
  | 'Semester'
  | 'Holiday'
  | 'College Events'
  | 'Assignment Deadline'
  | 'Registration'
  | 'Other Academic Activities';

export interface AcademicEventRecord {
  id: string;
  title: string;
  description: string;
  category: AcademicEventCategory;
  department: string;
  start_at: string;
  end_at: string;
  attachment_path: string | null;
  attachment_name: string | null;
  status: 'draft' | 'published' | 'unpublished';
  created_at: string;
  updated_at: string;
}

export type ComplaintCategory =
  | 'Infrastructure'
  | 'Academics'
  | 'Transportation'
  | 'Hostel'
  | 'Library'
  | 'IT Services'
  | 'Other';

export type ComplaintPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ComplaintStatus =
  | 'Submitted'
  | 'Under Review'
  | 'In Progress'
  | 'Resolved'
  | 'Rejected';

export interface ComplaintRecord {
  id: string;
  user_id: string;
  title: string;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  description: string;
  student_followup: string;
  attachment_path: string | null;
  attachment_name: string | null;
  status: ComplaintStatus;
  assigned_department: string | null;
  admin_response: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export type LibraryAvailabilityStatus = 'Available' | 'Limited' | 'Unavailable';

export interface LibraryBookRecord {
  id: string;
  title: string;
  author: string;
  isbn: string;
  subject: string;
  category: string;
  total_copies: number;
  available_copies: number;
  availability_status?: LibraryAvailabilityStatus;
  shelf_location: string;
  created_at: string;
  updated_at: string;
}

export interface LibraryInfoRecord {
  id: number;
  timings: string;
  rules: string;
  borrowing_guidelines?: string;
  resources?: string;
  announcement: string;
  guideline_path: string | null;
  guideline_name: string | null;
}

export interface CollegeServicesOverviewStats {
  published_notices: number;
  upcoming_academic_events: number;
  total_complaints: number;
  pending_complaints: number;
  resolved_complaints: number;
  total_books: number;
}

// Retained exclusively for the separate top-level Campus Events (/events) page
export interface EnhancedEventRecord {
  id: string;
  title: string;
  description: string;
  event_date: string;
  venue: string;
  status: 'draft' | 'published' | 'unpublished';
  organizer?: string;
  banner_path?: string | null;
  capacity?: number | null;
  registration_enabled?: boolean;
  registration_deadline?: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  title: string;
  message: string;
  category: string;
  link_path: string | null;
  is_read: boolean;
  created_at: string;
}
