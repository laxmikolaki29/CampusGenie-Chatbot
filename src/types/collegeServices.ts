export type NoticeCategory =
  | 'General'
  | 'Examination'
  | 'Academic'
  | 'Departmental'
  | 'Events'
  | 'Placement'
  | 'Administrative';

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
  | 'Semester'
  | 'Examination'
  | 'Holiday'
  | 'Assignment Deadline'
  | 'Registration Deadline'
  | 'College Event'
  | 'Academic';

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

export type CertificateType =
  | 'Bonafide Certificate'
  | 'Transfer Certificate'
  | 'Character Certificate'
  | 'Study Certificate'
  | 'Course Completion Certificate'
  | 'Other';

export type CertificateStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Processing'
  | 'Approved'
  | 'Rejected'
  | 'Ready for Collection'
  | 'Completed';

export interface CertificateRequestRecord {
  id: string;
  user_id: string;
  student_name: string;
  student_id_number: string;
  department: string;
  course_semester: string;
  certificate_type: CertificateType;
  purpose: string;
  additional_info: string;
  supporting_doc_path: string | null;
  supporting_doc_name: string | null;
  status: CertificateStatus;
  rejection_reason: string | null;
  admin_remarks: string | null;
  issued_file_path: string | null;
  issued_file_name: string | null;
  created_at: string;
  updated_at: string;
}

export interface CertificateHistoryRecord {
  id: string;
  request_id: string;
  status: string;
  note: string;
  created_at: string;
}

export type ComplaintCategory =
  | 'Infrastructure'
  | 'Hostel'
  | 'Transportation'
  | 'Academics'
  | 'Faculty'
  | 'Library'
  | 'IT Services'
  | 'Other';

export type ComplaintPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ComplaintStatus =
  | 'Submitted'
  | 'Under Review'
  | 'Assigned'
  | 'In Progress'
  | 'Resolved'
  | 'Closed'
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
  created_at: string;
  updated_at: string;
}

export interface FacultyRecord {
  id: string;
  full_name: string;
  designation: string;
  department: string;
  qualification: string;
  specialization: string;
  official_email: string;
  office_location: string;
  consultation_hours: string;
  photo_path: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type LostFoundCategory =
  | 'Electronics'
  | 'Books & Notes'
  | 'ID / Cards'
  | 'Keys'
  | 'Clothing'
  | 'Bags'
  | 'Accessories'
  | 'Other';

export type LostFoundStatus =
  | 'Pending Approval'
  | 'Published'
  | 'Claim Requested'
  | 'Under Verification'
  | 'Returned'
  | 'Closed';

export interface LostFoundItemRecord {
  id: string;
  user_id: string;
  item_type: 'lost' | 'found';
  item_name: string;
  category: LostFoundCategory;
  description: string;
  approx_date: string;
  location: string;
  photo_path: string | null;
  status: LostFoundStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface LostFoundClaimRecord {
  id: string;
  item_id: string;
  claimant_id: string;
  proof_description: string;
  status: 'Pending' | 'Verified' | 'Rejected';
  admin_note: string | null;
  created_at: string;
}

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

export interface EventRegistrationRecord {
  id: string;
  event_id: string;
  user_id: string;
  student_name: string;
  status: 'registered' | 'cancelled';
  created_at: string;
}

export interface TransportRouteRecord {
  id: string;
  route_number: string;
  route_name: string;
  area: string;
  pickup_location: string;
  drop_location: string;
  bus_info: string;
  schedule_note: string;
  announcement: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TransportStopRecord {
  id: string;
  route_id: string;
  stop_name: string;
  stop_time: string;
  stop_order: number;
}

export interface LibraryBookRecord {
  id: string;
  title: string;
  author: string;
  isbn: string;
  subject: string;
  category: string;
  total_copies: number;
  available_copies: number;
  shelf_location: string;
  created_at: string;
  updated_at: string;
}

export interface BookReservationRecord {
  id: string;
  book_id: string;
  user_id: string;
  status: 'Requested' | 'Approved' | 'Issued' | 'Returned' | 'Cancelled' | 'Rejected';
  due_date: string | null;
  admin_note: string | null;
  created_at: string;
}

export interface LibraryInfoRecord {
  id: number;
  timings: string;
  rules: string;
  announcement: string;
  guideline_path: string | null;
  guideline_name: string | null;
}

export type PlacementApplicationStatus =
  | 'Applied'
  | 'Under Review'
  | 'Shortlisted'
  | 'Interview Scheduled'
  | 'Selected'
  | 'Rejected';

export interface PlacementOpportunityRecord {
  id: string;
  opportunity_type: 'placement' | 'internship';
  company_name: string;
  role_title: string;
  description: string;
  eligibility: string;
  required_skills: string;
  compensation: string;
  deadline: string | null;
  jd_file_path: string | null;
  jd_file_name: string | null;
  applications_enabled: boolean;
  status: 'draft' | 'published' | 'closed';
  created_at: string;
  updated_at: string;
}

export interface PlacementApplicationRecord {
  id: string;
  opportunity_id: string;
  user_id: string;
  student_name: string;
  student_email: string;
  department: string;
  cover_note: string;
  resume_path: string | null;
  resume_name: string | null;
  status: PlacementApplicationStatus;
  admin_note: string | null;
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
