// Collaboration rendering (parity build step 1): pure HTML string
// builders for presence, comments, the activity feed, and the
// members and invite section. The host (ui/app.ts) wires the
// data-collab-* actions to services/collaboration.ts; these builders
// hold no state and touch no DOM, so they render identically in the
// app and in tests. Rules (who may comment, who may delete) come
// from core/collaboration.ts, never re decided here.

import {
  canDeleteComment,
  roleCanComment,
  roleCanManageMembers,
  type ActivityEntry,
  type PresenceMember,
  type TripComment,
  type TripRole,
} from '../core/collaboration';
import type {
  TripInviteLink,
  TripMemberInfo,
} from '../services/collaboration';

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function whenLabel(iso: string): string {
  // ISO instants render as the plain date and clock reading; the
  // panel is a log, not a schedule, so no zone conversion is offered.
  return iso.length >= 16 ? iso.slice(0, 10) + ' ' + iso.slice(11, 16) : iso;
}

function initials(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Who is viewing the trip now. An empty room renders nothing:
 *  absence of presence is not a fact worth a line of chrome.
 *  A room of one (the solo traveler) also renders nothing:
 *  "Viewing now: You" on a solo trip is noise, not information. */
export function presenceHtml(members: readonly PresenceMember[]): string {
  if (members.length <= 1) return '';
  const faces = members
    .map(
      (m) =>
        '<span class="collab-presence__face" title="' +
        esc(m.label) +
        '">' +
        esc(initials(m.label)) +
        '</span>',
    )
    .join('');
  const names = members.map((m) => m.label).join(', ');
  return (
    '<div class="collab-presence" aria-label="Viewing this trip now">' +
    faces +
    '<span class="collab-presence__names">Viewing now: ' +
    esc(names) +
    '</span></div>'
  );
}

export interface CommentsSectionInput {
  /** 'day' for a day's comments, 'item' for one block's. */
  target: 'day' | 'item';
  comments: readonly TripComment[];
  myUserId: string | null;
  myRole: TripRole | null;
}

/** One comments section: the thread, a delete button where the
 *  rules allow one, and the add form when the reader is a member.
 *  A viewer sees the form too (discussion is not a plan write); a
 *  signed out or non member reader sees the thread only. */
export function commentsHtml(input: CommentsSectionInput): string {
  const { comments, myUserId, myRole } = input;
  let html = '<section class="collab-comments"><h3>Comments</h3>';
  if (comments.length === 0) {
    html += '<p class="collab-comments__empty">No comments yet.</p>';
  } else {
    html += '<ul class="collab-comments__list">';
    for (const comment of comments) {
      html +=
        '<li class="collab-comments__item" data-comment-id="' +
        esc(comment.id) +
        '"><p class="collab-comments__meta"><strong>' +
        esc(comment.authorLabel) +
        '</strong> <span>' +
        esc(whenLabel(comment.createdAtISO)) +
        (comment.editedAtISO ? ' (edited)' : '') +
        '</span></p><p class="collab-comments__body">' +
        esc(comment.body) +
        '</p>';
      if (canDeleteComment(comment, myUserId, myRole)) {
        html +=
          '<button type="button" class="btn-quiet collab-comments__delete" data-collab-delete="' +
          esc(comment.id) +
          '">Delete</button>';
      }
      html += '</li>';
    }
    html += '</ul>';
  }
  if (myUserId && roleCanComment(myRole)) {
    html +=
      '<form class="collab-comments__form" data-collab-form="' +
      input.target +
      '"><label class="collab-comments__label">Add a comment' +
      '<textarea class="collab-comments__input" autocomplete="off" data-collab-body rows="2" maxlength="2000" placeholder="Say something about this ' +
      (input.target === 'day' ? 'day' : 'stop') +
      '"></textarea></label>' +
      '<button type="submit" class="btn-secondary">Comment</button></form>';
  }
  return html + '</section>';
}

/** The trip activity feed: member changes in plain words, newest
 *  first. An empty feed renders a quiet line, not a blank hole. */
export function activityHtml(entries: readonly ActivityEntry[]): string {
  let html = '<section class="collab-activity"><h3>Trip activity</h3>';
  if (entries.length === 0) {
    html += '<p class="collab-activity__empty">Nothing yet.</p>';
  } else {
    html += '<ul class="collab-activity__list">';
    for (const entry of entries) {
      html +=
        '<li class="collab-activity__item"><span class="collab-activity__when">' +
        esc(whenLabel(entry.atISO)) +
        '</span> ' +
        esc(entry.text) +
        '</li>';
    }
    html += '</ul>';
  }
  return html + '</section>';
}

export interface MembersSectionInput {
  members: readonly TripMemberInfo[];
  /** Display labels by user id, where the host knows them. */
  memberLabels?: ReadonlyMap<string, string>;
  /** Each member's traveler look (avatar id, skin id), where their profile shares it. */
  memberLooks?: ReadonlyMap<string, { avatar: string; skin: string }>;
  myRole: TripRole | null;
  inviteLinks: readonly TripInviteLink[];
}

/** The members and invite section for the trip page: who belongs,
 *  with what role, and (owner only) the invite link tools. Invite
 *  links are shown by their path only; the full URL is the host's
 *  to assemble from its own origin. */
export function membersHtml(input: MembersSectionInput): string {
  let html = '<section class="collab-members"><h3>People on this trip</h3>';
  if (input.members.length === 0) {
    html +=
      '<p class="collab-members__empty">Just you so far. Invite people to plan together.</p>';
  } else {
    html += '<ul class="collab-members__list">';
    for (const member of input.members) {
      const label =
        input.memberLabels?.get(member.userId) ?? 'A trip member';
      const look = input.memberLooks?.get(member.userId);
      html +=
        '<li class="collab-members__item">' +
        (look && look.avatar ? '<span class="collab-members__face" data-avatar-art="' + esc(look.avatar) + '" data-skin="' + esc(look.skin) + '" aria-hidden="true"></span>' : '') +
        '<span class="collab-members__name">' +
        esc(label) +
        '</span> <span class="collab-members__role">' +
        esc(member.role) +
        '</span></li>';
    }
    html += '</ul>';
  }
  if (roleCanManageMembers(input.myRole)) {
    html +=
      '<form class="collab-members__invite" data-collab-invite-form>' +
      '<label>Invite as <select data-collab-invite-role autocomplete="off">' +
      '<option value="viewer">viewer</option>' +
      '<option value="editor">editor</option>' +
      '</select></label>' +
      '<button type="submit" class="btn-secondary">Create invite link</button></form>';
    const live = input.inviteLinks.filter((l) => !l.revoked);
    if (live.length > 0) {
      html += '<ul class="collab-members__links">';
      for (const link of live) {
        html +=
          '<li class="collab-members__link"><code>' +
          esc(link.path) +
          '</code> <span>' +
          esc(link.role) +
          '</span> ' +
          '<button type="button" class="btn-quiet" data-collab-invite-code="' +
          esc(link.path) +
          '">Show as a code</button> ' +
          '<button type="button" class="btn-quiet" data-collab-invite-revoke="' +
          esc(link.id) +
          '">Revoke</button></li>';
      }
      html += '</ul>';
    }
  }
  return html + '</section>';
}
