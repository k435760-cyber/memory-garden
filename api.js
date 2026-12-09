// 데이터 계층: Supabase 실제 연결 + ?demo=1 미리보기용 메모리 버전
import { CONFIG } from './config.js';

const LCOLS = 'id,sender_id,recipient_id,kind,body,style,created_at,read_at,deliver_at,delivered,ink_v:ink->v';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pairTopic = (a, b) => 'mg-dm:' + [a, b].sort().join('_');

/* ---------------- Supabase ---------------- */
export async function createSupabaseApi() {
  // vendor/supabase-2.120.0.js (UMD) 가 window.supabase 를 만든다
  const { createClient } = window.supabase;
  const sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
  });
  const ok = ({ data, error }) => { if (error) throw error; return data; };
  let me = null, token = null;
  const rand = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const extOf = b => (b.type === 'image/webp' ? 'webp' : b.type === 'image/png' ? 'png' : 'jpg');

  return {
    demo: false,
    async session() { const { data } = await sb.auth.getSession(); me = data.session?.user ?? null; token = data.session?.access_token ?? null; return me; },
    onAuth(cb) { sb.auth.onAuthStateChange((_e, s) => { me = s?.user ?? null; token = s?.access_token ?? null; cb(me); }); },
    // 사이트를 떠나는 순간을 '최근 접속' 시각으로 남긴다. 페이지가 닫혀도 전송되도록 keepalive 요청 사용
    markLeft() {
      if (!me || !token) return;
      try {
        fetch(`${CONFIG.SUPABASE_URL}/rest/v1/mg_profiles?id=eq.${me.id}`, {
          method: 'PATCH', keepalive: true,
          headers: { apikey: CONFIG.SUPABASE_KEY, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
        }).catch(() => {});
      } catch { /* 닫히는 중 */ }
    },
    signIn() {
      return sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } },
      });
    },
    signOut() { return sb.auth.signOut(); },
    async myProfile() { return ok(await sb.from('mg_profiles').select('*').eq('id', me.id).maybeSingle()); },
    async guardianStatus() { return ok(await sb.from('mg_guardian_consents').select('requested_at,verified_at').eq('user_id', me.id).maybeSingle()); },
    async join(p) {
      return ok(await sb.rpc('mg_join', {
        p_name: p.name, p_avatar: p.avatar, p_over14: p.over14,
        p_guardian_name: p.guardianName || null, p_guardian_contact: p.guardianContact || null, p_guardian_agree: !!p.guardianAgree,
      }));
    },
    async updateProfile(patch) { return ok(await sb.from('mg_profiles').update(patch).eq('id', me.id).select().single()); },
    async touch() { await sb.from('mg_profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', me.id); },
    // 나에게 보이는 친구 목록 (나에게 지정된 멀티프로필이 있으면 그것으로 보임)
    async profiles() { return ok(await sb.rpc('mg_people')); },
    async uploadAvatar(blob, prefix = 'me') {
      const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
      const path = `${me.id}/${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
      ok(await sb.storage.from('mg-avatars').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false }));
      return sb.storage.from('mg-avatars').getPublicUrl(path).data.publicUrl;
    },
    async removeAvatar(url) {
      const mark = '/mg-avatars/';
      const i = url ? url.indexOf(mark) : -1;
      if (i < 0) return;
      const path = decodeURIComponent(url.slice(i + mark.length).split('?')[0]);
      if (path.startsWith(me.id + '/')) await sb.storage.from('mg-avatars').remove([path]);
    },
    async multi() {
      const [p, m] = await Promise.all([
        sb.from('mg_multi_profiles').select('id,display_name,avatar_url,bio,created_at').order('created_at'),
        sb.from('mg_multi_members').select('viewer_id,profile_id'),
      ]);
      return { profiles: ok(p), members: ok(m) };
    },
    async saveMulti(mp, viewers) {
      const row = { display_name: mp.display_name, avatar_url: mp.avatar_url || null, bio: mp.bio || null };
      const saved = mp.id
        ? ok(await sb.from('mg_multi_profiles').update(row).eq('id', mp.id).select('id,display_name,avatar_url,bio,created_at').single())
        : ok(await sb.from('mg_multi_profiles').insert({ ...row, owner_id: me.id }).select('id,display_name,avatar_url,bio,created_at').single());
      // 이 프로필을 볼 친구: 빠진 친구는 지우고, 고른 친구는 (다른 멀티프로필에서 옮겨) 지정
      let del = sb.from('mg_multi_members').delete().eq('profile_id', saved.id);
      if (viewers.length) del = del.not('viewer_id', 'in', `(${viewers.join(',')})`);
      ok(await del);
      if (viewers.length) ok(await sb.from('mg_multi_members').upsert(viewers.map(v => ({ owner_id: me.id, viewer_id: v, profile_id: saved.id }))));
      return saved;
    },
    async deleteMulti(id) { ok(await sb.from('mg_multi_profiles').delete().eq('id', id)); },
    async letters() {
      return ok(await sb.from('mg_letters').select(LCOLS).order('deliver_at', { ascending: false }).limit(500));
    },
    async sendLetter(l) {
      const row = { sender_id: me.id, recipient_id: l.to, kind: l.kind, body: l.body || null, style: l.style };
      if (l.deliverAt) row.deliver_at = l.deliverAt;
      if (l.ink) row.ink = l.ink;
      return ok(await sb.from('mg_letters').insert(row).select(LCOLS).single());
    },
    async letterInk(id) { return ok(await sb.from('mg_letters').select('ink').eq('id', id).single()).ink; },
    async cancelLetter(id) { return ok(await sb.rpc('mg_cancel_letter', { p_id: id })); },
    async garden() { return ok(await sb.from('mg_gardens').select('data').eq('user_id', me.id).maybeSingle())?.data || {}; },
    async saveGarden(data) { ok(await sb.from('mg_gardens').upsert({ user_id: me.id, data, updated_at: new Date().toISOString() })); },
    async album() { return ok(await sb.from('mg_album').select('letter_id,note,created_at').order('created_at', { ascending: false })); },
    async albumAdd(letterId, note) { return ok(await sb.from('mg_album').upsert({ owner_id: me.id, letter_id: letterId, note: note || null }).select('letter_id,note,created_at').single()); },
    async albumRemove(letterId) { ok(await sb.from('mg_album').delete().eq('owner_id', me.id).eq('letter_id', letterId)); },
    async markLetterRead(id) { ok(await sb.rpc('mg_mark_letter_read', { p_id: id })); },
    async hideLetter(id) { ok(await sb.rpc('mg_hide_letter', { p_id: id })); },
    async conversations() { return ok(await sb.rpc('mg_conversations')); },
    async wrapped(year) { return ok(await sb.rpc('mg_wrapped', { p_year: year })); },
    async couples() { return ok(await sb.from('mg_couples').select('id,a,b,status,created_at,accepted_at')); },
    async coupleRequest(partner) { ok(await sb.rpc('mg_couple_request', { p_partner: partner })); },
    async coupleRespond(id, accept) { ok(await sb.rpc('mg_couple_respond', { p_id: id, p_accept: accept })); },
    async coupleEnd(id) { ok(await sb.rpc('mg_couple_end', { p_id: id })); },
    async report(target, reason, detail) { ok(await sb.rpc('mg_report', { p_target: target, p_reason: reason, p_detail: detail || '' })); },
    // 문의하기
    async inquirySend(kind, body, meta) { return ok(await sb.rpc('mg_inquiry_send', { p_kind: kind, p_body: body, p_meta: meta || null })); },
    async myInquiries() { return ok(await sb.rpc('mg_my_inquiries')) || []; },
    // 차단: 내가 차단한 목록만 보인다 (상대는 차단당한 사실을 알 수 없음)
    async blocks() { return ok(await sb.from('mg_blocks').select('blocked,created_at').order('created_at', { ascending: false })); },
    async block(target) { ok(await sb.rpc('mg_block', { p_target: target })); },
    async unblock(target) { ok(await sb.rpc('mg_unblock', { p_target: target })); },
    // 팔로우(가입자 모두에게 보임)와 친한 친구(나만 봄)
    async social() {
      const [f, c] = await Promise.all([
        sb.from('mg_follows').select('follower,followee,created_at').limit(20000),
        sb.from('mg_close_friends').select('friend'),
      ]);
      return { follows: ok(f), close: ok(c).map(x => x.friend) };
    },
    async follow(id) { ok(await sb.from('mg_follows').insert({ followee: id })); },
    async unfollow(id) { ok(await sb.from('mg_follows').delete().eq('follower', me.id).eq('followee', id)); },
    async removeFollower(id) { ok(await sb.from('mg_follows').delete().eq('follower', id).eq('followee', me.id)); },
    async closeAdd(id) { ok(await sb.from('mg_close_friends').insert({ friend: id })); },
    async closeRemove(id) { ok(await sb.from('mg_close_friends').delete().eq('owner', me.id).eq('friend', id)); },
    // 방명록
    async guestbook(owner) { return ok(await sb.from('mg_guestbook').select('id,owner,author,body,created_at').eq('owner', owner).order('created_at', { ascending: false }).limit(100)); },
    async guestbookWrite(owner, body) { return ok(await sb.from('mg_guestbook').insert({ owner, body }).select('id,owner,author,body,created_at').single()); },
    async guestbookDelete(gid) { ok(await sb.from('mg_guestbook').delete().eq('id', gid)); },
    // 초대 링크
    async myInvite() { return ok(await sb.rpc('mg_my_invite')); },
    async invitedCount() { const { count, error } = await sb.from('mg_invited').select('invitee', { count: 'exact', head: true }).eq('inviter', me.id); if (error) throw error; return count || 0; },
    async useInvite(code) { const r = ok(await sb.rpc('mg_use_invite', { p_code: code })); return r?.[0] || null; },
    async messagesWith(partner, before) {
      if (!UUID.test(partner)) return []; // 필터 문자열에 들어가므로 UUID 만
      let q = sb.from('mg_messages').select('*')
        .or(`and(sender_id.eq.${me.id},recipient_id.eq.${partner}),and(sender_id.eq.${partner},recipient_id.eq.${me.id})`)
        .order('created_at', { ascending: false }).limit(60);
      if (before) q = q.lt('created_at', before);
      return ok(await q).reverse();
    },
    // extra: 사진 { image_path, image_w, image_h } 또는 파일 { file_path, file_name, file_size, file_type }
    async sendMessage(to, body, extra) {
      return ok(await sb.from('mg_messages').insert({ sender_id: me.id, recipient_id: to, body: body || '', ...extra }).select().single());
    },
    // 채팅 사진·파일: 비공개 저장소에 보낸사람/받는사람(또는 g-단톡방)/파일 로 올리고, 볼 때는 1시간짜리 서명 주소를 쓴다
    async uploadChat(folder, blob, ext = extOf(blob), type = blob.type) {
      const path = `${me.id}/${folder}/${rand()}.${ext}`;
      ok(await sb.storage.from('mg-chat').upload(path, blob, { contentType: type, upsert: false }));
      return path;
    },
    async chatImageUrls(paths) {
      const data = ok(await sb.storage.from('mg-chat').createSignedUrls(paths, 3600));
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    },
    // 파일은 원래 이름으로 내려받게 한다
    async chatFileUrl(path, name) { return ok(await sb.storage.from('mg-chat').createSignedUrl(path, 3600, { download: name })).signedUrl; },
    async removeChatFile(path) { if (path?.startsWith(me.id + '/')) await sb.storage.from('mg-chat').remove([path]); },
    // 사라지는 메시지: 대화방 타이머 (초, 0=끔) · 시간이 지나 지워진 메시지의 첨부 파일 정리
    async dmTimers() { return ok(await sb.from('mg_dm_timers').select('a,b,ttl,set_by')).map(r => ({ partner: r.a === me.id ? r.b : r.a, ttl: r.ttl, set_by: r.set_by })); },
    async setDmTimer(partner, ttl) { ok(await sb.rpc('mg_dm_timer_set', { p_partner: partner, p_ttl: ttl })); },
    async cleanTrash() {
      const rows = ok(await sb.from('mg_file_trash').select('path,bucket').limit(500));
      if (!rows.length) return 0;
      for (const b of ['mg-chat', 'mg-posts']) {
        const mine = rows.filter(r => (r.bucket || 'mg-chat') === b && r.path.startsWith(me.id + '/')).map(r => r.path);
        if (mine.length) ok(await sb.storage.from(b).remove(mine));
      }
      ok(await sb.from('mg_file_trash').delete().in('path', rows.map(r => r.path)));
      return rows.length;
    },
    // 게시물 · 숏폼 (볼 수 있는 글만 서버가 골라 준다)
    async feed({ mode = 'all', before = null, author = null, tag = null, limit = 18 } = {}) {
      return ok(await sb.rpc('mg_feed', { p_mode: mode, p_before: before, p_author: author, p_tag: tag, p_limit: limit }));
    },
    async post(id) { return ok(await sb.rpc('mg_post_one', { p_id: id }))?.[0] || null; },
    async postCounts(id) { return ok(await sb.rpc('mg_post_counts', { p_id: id })) || { posts: 0, shorts: 0 }; },
    async uploadPostFile(blob, ext) {
      const path = `${me.id}/${rand()}.${ext}`;
      ok(await sb.storage.from('mg-posts').upload(path, blob, { contentType: blob.type, cacheControl: '31536000', upsert: false }));
      return path;
    },
    async removePostFiles(paths) { const mine = paths.filter(p => p?.startsWith(me.id + '/')); if (mine.length) await sb.storage.from('mg-posts').remove(mine); },
    async postUrls(paths) {
      const data = ok(await sb.storage.from('mg-posts').createSignedUrls(paths, 3600));
      return Object.fromEntries(data.filter(d => d.signedUrl).map(d => [d.path, d.signedUrl]));
    },
    async createPost(p) {
      return ok(await sb.from('mg_posts').insert({ kind: p.kind, body: p.body || '', media: p.media || [], poster: p.poster || null, duration: p.duration || null, visibility: p.visibility })
        .select('id').single()).id;
    },
    async editPost(id, patch) { ok(await sb.from('mg_posts').update(patch).eq('id', id)); },
    async deletePost(id) { ok(await sb.from('mg_posts').delete().eq('id', id)); await this.cleanTrash().catch(() => {}); },
    async like(id, on) { ok(on ? await sb.from('mg_post_likes').insert({ post_id: id }) : await sb.from('mg_post_likes').delete().eq('post_id', id).eq('user_id', me.id)); },
    async save(id, on) { ok(on ? await sb.from('mg_post_saves').insert({ post_id: id }) : await sb.from('mg_post_saves').delete().eq('post_id', id).eq('user_id', me.id)); },
    async likers(id) { return ok(await sb.from('mg_post_likes').select('user_id,created_at').eq('post_id', id).order('created_at', { ascending: false }).limit(300)); },
    async comments(id) { return ok(await sb.from('mg_post_comments').select('id,post_id,author,parent_id,body,created_at').eq('post_id', id).order('created_at').limit(500)); },
    async comment(postId, body, parent = null) {
      return ok(await sb.from('mg_post_comments').insert({ post_id: postId, body, parent_id: parent }).select('id,post_id,author,parent_id,body,created_at').single());
    },
    async deleteComment(id) { ok(await sb.from('mg_post_comments').delete().eq('id', id)); },
    // 비공개 계정 팔로우 요청
    async followRequests() { return ok(await sb.from('mg_follow_requests').select('requester,target,created_at')); },
    async requestFollow(id) { ok(await sb.from('mg_follow_requests').insert({ target: id })); },
    async cancelRequest(id) { ok(await sb.from('mg_follow_requests').delete().eq('requester', me.id).eq('target', id)); },
    async acceptRequest(id) { ok(await sb.rpc('mg_follow_accept', { p_requester: id })); },
    // 짝사랑: 내가 고른 사람만 나에게 보인다. 서로 고르면 mutual
    async crushes() { return ok(await sb.rpc('mg_crush_list')) || []; },
    async addCrush(id) { return ok(await sb.rpc('mg_crush_add', { p_target: id })); },
    async removeCrush(id) { ok(await sb.rpc('mg_crush_remove', { p_target: id })); },
    async crushSeen() { ok(await sb.rpc('mg_crush_seen')); },
    async declineRequest(id) { ok(await sb.from('mg_follow_requests').delete().eq('requester', id).eq('target', me.id)); },
    // 알림함
    async notifications() {
      return ok(await sb.from('mg_notifications').select('id,actor,kind,post_id,comment_id,event_id,created_at,read_at,comment:mg_post_comments(body),event:mg_events(title,day,at)')
        .eq('user_id', me.id).order('created_at', { ascending: false }).limit(100));
    },
    async readNotifications() { ok(await sb.from('mg_notifications').update({ read_at: new Date().toISOString() }).eq('user_id', me.id).is('read_at', null)); },
    async deleteNotification(id) { ok(await sb.from('mg_notifications').delete().eq('id', id)); },
    // 캘린더: 나만 보는 일정 + 1:1 대화 상대와 함께 보는 일정 (from·to: 'YYYY-MM-DD')
    async events(from, to) {
      return ok(await sb.from('mg_events').select('id,owner,partner,title,day,at,note,remind,created_at').gte('day', from).lte('day', to).order('day').order('at', { nullsFirst: true }).limit(1000));
    },
    async addEvent(e) { return ok(await sb.from('mg_events').insert({ partner: e.partner || null, title: e.title, day: e.day, at: e.at || null, note: e.note || null, remind: e.remind ?? null }).select('id,owner,partner,title,day,at,note,remind,created_at').single()); },
    async editEvent(id, e) { return ok(await sb.from('mg_events').update({ title: e.title, day: e.day, at: e.at || null, note: e.note || null, remind: e.remind ?? null }).eq('id', id).select('id,owner,partner,title,day,at,note,remind,created_at').single()); },
    async deleteEvent(id) { ok(await sb.from('mg_events').delete().eq('id', id)); },
    // 함께 보는 일정이 바뀌면 알려 준다. 캘린더 기능이 서버에 있을 때만 따로 구독한다
    liveEvents(fn) {
      const ch = sb.channel('mg-ev-' + me.id).on('postgres_changes', { event: '*', schema: 'public', table: 'mg_events' }, p => fn(p)).subscribe();
      return () => sb.removeChannel(ch);
    },
    // 단톡방
    async groups() { return ok(await sb.rpc('mg_groups_list')); },
    async groupMembers(g) { return ok(await sb.from('mg_group_members').select('user_id,joined_at,last_read_at').eq('group_id', g)); },
    async groupMessages(g, before) {
      let q = sb.from('mg_group_messages').select('*').eq('group_id', g).order('created_at', { ascending: false }).limit(60);
      if (before) q = q.lt('created_at', before);
      return ok(await q).reverse();
    },
    async sendGroupMessage(g, body, extra) {
      return ok(await sb.from('mg_group_messages').insert({ group_id: g, sender_id: me.id, body: body || '', ...extra }).select().single());
    },
    async deleteGroupMessage(i) { ok(await sb.from('mg_group_messages').delete().eq('id', i)); },
    // 답장 인용용: 화면에 없는 원래 메시지 (볼 수 있는 것만 돌아온다)
    async messagesByIds(group, ids) { return ok(await sb.from(group ? 'mg_group_messages' : 'mg_messages').select('*').in('id', ids)); },
    async createGroup(name, ids) { return ok(await sb.rpc('mg_group_create', { p_name: name || null, p_members: ids })); },
    async inviteGroup(g, ids) { ok(await sb.rpc('mg_group_invite', { p_group: g, p_members: ids })); },
    async renameGroup(g, name) { ok(await sb.rpc('mg_group_rename', { p_group: g, p_name: name })); },
    async leaveGroup(g) { ok(await sb.rpc('mg_group_leave', { p_group: g })); },
    async readGroup(g) { ok(await sb.rpc('mg_group_read', { p_group: g })); },
    // 관리자 (서버가 관리자인지 확인한다)
    async isAdmin() { return !!ok(await sb.rpc('mg_is_admin')); },
    async myStatus() { return ok(await sb.rpc('mg_my_status')); },
    async adminIds() { return ok(await sb.rpc('mg_admin_ids')) || []; },
    async adminWelcome() { return ok(await sb.rpc('mg_admin_welcome')); },
    async adminGrant(u) { ok(await sb.rpc('mg_admin_grant', { p_user: u })); },
    async adminRevoke(u) { ok(await sb.rpc('mg_admin_revoke', { p_user: u })); },
    async adminBlocks(u) { return ok(await sb.rpc('mg_admin_blocks', { p_user: u || null })); },
    async adminUnblock(a, b) { ok(await sb.rpc('mg_admin_unblock', { p_blocker: a, p_blocked: b })); },
    async adminBanned() { return ok(await sb.rpc('mg_admin_banned')); },
    async adminUnban(u) { ok(await sb.rpc('mg_admin_unban', { p_user: u })); },
    async adminStats() { return ok(await sb.rpc('mg_admin_stats')); },
    async adminUsers(q) { return ok(await sb.rpc('mg_admin_users', { p_q: q || null })); },
    async adminSetStatus(u, st, note) { ok(await sb.rpc('mg_admin_set_status', { p_user: u, p_status: st, p_note: note || null })); },
    async adminReports(all) { return ok(await sb.rpc('mg_admin_reports', { p_all: !!all })); },
    async adminReportSet(i, st) { ok(await sb.rpc('mg_admin_report_set', { p_id: i, p_status: st })); },
    async adminInquiries(all) { return ok(await sb.rpc('mg_admin_inquiries', { p_all: !!all })) || []; },
    async adminInquirySet(i, st, answer) { ok(await sb.rpc('mg_admin_inquiry_set', { p_id: i, p_status: st, p_answer: answer || null })); },
    async adminDeleteMessage(i) { return ok(await sb.rpc('mg_admin_delete_message', { p_id: i })); },
    async adminLog() { return ok(await sb.rpc('mg_admin_log')); },
    // 방장
    async kickGroup(g, u) { ok(await sb.rpc('mg_group_kick', { p_group: g, p_user: u })); },
    async giveOwner(g, u) { ok(await sb.rpc('mg_group_owner', { p_group: g, p_user: u })); },
    // 채팅봇
    async groupBots(g) { return ok(await sb.from('mg_group_bots').select('id,body,next_at,repeat').eq('group_id', g).order('next_at')); },
    async addBot(g, body, at, repeat) { return ok(await sb.rpc('mg_group_bot_add', { p_group: g, p_body: body, p_at: at, p_repeat: repeat })); },
    async delBot(i) { ok(await sb.rpc('mg_group_bot_del', { p_id: i })); },
    async markMessagesRead(partner) { return ok(await sb.rpc('mg_mark_messages_read', { p_partner: partner })); },
    async deleteMessage(id) { ok(await sb.from('mg_messages').delete().eq('id', id)); },
    async leave() {
      // 올린 프로필 사진·게시물 파일부터 지운다
      try {
        for (let i = 0; i < 20; i++) {
          const files = ok(await sb.storage.from('mg-posts').list(me.id, { limit: 1000 }));
          if (!files.length) break;
          await sb.storage.from('mg-posts').remove(files.map(f => `${me.id}/${f.name}`));
        }
      } catch { /* 파일이 없거나 이미 지워짐 */ }
      try {
        const files = ok(await sb.storage.from('mg-avatars').list(me.id, { limit: 100 }));
        if (files.length) await sb.storage.from('mg-avatars').remove(files.map(f => `${me.id}/${f.name}`));
      } catch { /* 파일이 없거나 이미 지워짐 */ }
      try {
        const dirs = ok(await sb.storage.from('mg-chat').list(me.id, { limit: 1000 }));
        for (const d of dirs) {
          const files = ok(await sb.storage.from('mg-chat').list(`${me.id}/${d.name}`, { limit: 1000 }));
          if (files.length) await sb.storage.from('mg-chat').remove(files.map(f => `${me.id}/${d.name}/${f.name}`));
        }
      } catch { /* 보낸 사진이 없음 */ }
      ok(await sb.rpc('mg_leave')); await sb.auth.signOut();
    },

    async live(h) {
      await sb.realtime.setAuth();
      const db = sb.channel('mg-db-' + me.id)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_letters', filter: `recipient_id=eq.${me.id}` }, p => h.letter?.(p.new))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mg_letters', filter: `sender_id=eq.${me.id}` }, p => h.letterUpdate?.(p.new))
        // 예약 편지는 도착 시각에 delivered 가 바뀌며(UPDATE) 받는 사람에게 처음 보인다
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mg_letters', filter: `recipient_id=eq.${me.id}` }, p => h.letterArrive?.(p.new))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_messages', filter: `recipient_id=eq.${me.id}` }, p => h.message?.(p.new))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_messages', filter: `sender_id=eq.${me.id}` }, p => h.message?.(p.new))
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mg_messages', filter: `sender_id=eq.${me.id}` }, p => h.messageUpdate?.(p.new))
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'mg_messages' }, p => h.messageDelete?.(p.old))
        // 사라지는 메시지 타이머 (RLS 로 대화하는 두 사람에게만 온다)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_dm_timers' }, p => p.new?.a && h.dmTimer?.({ partner: p.new.a === me.id ? p.new.b : p.new.a, ttl: p.new.ttl, set_by: p.new.set_by }))
        // 단톡방 메시지는 RLS 로 내가 들어간 방(들어온 뒤의 것)만 온다
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_group_messages' }, p => h.groupMessage?.(p.new))
        .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'mg_group_messages' }, p => h.messageDelete?.(p.old))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_profiles' }, p => h.profile?.(p.new?.id ? p.new : null))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_couples' }, p => h.couples?.(p))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_pokes', filter: `to_id=eq.${me.id}` }, p => h.poke?.({ from: p.new.from_id }))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_follows', filter: `followee=eq.${me.id}` }, p => h.follow?.(p.new))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_guestbook', filter: `owner=eq.${me.id}` }, p => h.guestbook?.(p.new))
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mg_notifications', filter: `user_id=eq.${me.id}` }, p => h.notification?.(p.new))
        // 회의 (RLS 로 그 회의에 들어갈 수 있는 사람에게만 온다)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_meetings' }, p => h.meeting?.(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_meeting_items' }, p => h.meetingItem?.(p))
        .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_meeting_votes' }, p => h.meetingVote?.(p))
        .subscribe();
      const garden = sb.channel('mg-garden', { config: { private: true, presence: { key: me.id } } });
      garden.on('presence', { event: 'sync' }, () => h.presence?.(new Set(Object.keys(garden.presenceState()))))
        .subscribe(async s => { if (s === 'SUBSCRIBED' && !document.hidden) await garden.track({ at: Date.now() }); });
      return {
        // 다른 앱·탭으로 떠나면 접속 표시를 내리고, 돌아오면 다시 올린다
        away() { garden.untrack().catch(() => {}); },
        back() { garden.track({ at: Date.now() }).catch(() => {}); },
        // 눈뭉치는 받는 사람에게만 가는 기록으로 남긴다 (보낸 사람은 서버가 정함)
        async poke(to) { ok(await sb.from('mg_pokes').insert({ to_id: to })); },
        stop() { sb.removeChannel(db); sb.removeChannel(garden); },
      };
    },
    room(partner, onTyping) {
      const ch = sb.channel(pairTopic(me.id, partner), { config: { private: true } });
      ch.on('broadcast', { event: 'typing' }, ({ payload }) => { if (payload.from !== me.id) onTyping(payload.on); }).subscribe();
      return {
        typing(on) { ch.send({ type: 'broadcast', event: 'typing', payload: { from: me.id, on } }); },
        close() { sb.removeChannel(ch); },
      };
    },
    // 회의 ------------------------------------------------------------
    async meetingStart(dest, title) { return ok(await sb.rpc('mg_meeting_start', { p_group: dest.group || null, p_partner: dest.to || null, p_title: title || '' })); },
    async meetings(dest) { return ok(await sb.rpc('mg_meetings_of', { p_group: dest.group || null, p_partner: dest.to || null })) || []; },
    async meeting(id) { return ok(await sb.from('mg_meetings').select('*').eq('id', id).maybeSingle()); },
    async meetingItems(id) {
      const [it, v] = await Promise.all([
        sb.from('mg_meeting_items').select('*').eq('meeting_id', id).order('created_at'),
        sb.from('mg_meeting_votes').select('item_id,user_id,choice').eq('meeting_id', id)]);
      return { items: ok(it) || [], votes: ok(v) || [] };
    },
    async meetingEnd(id) { ok(await sb.rpc('mg_meeting_end', { p_id: id })); },
    async meetingMinutes(id, text) { ok(await sb.rpc('mg_meeting_minutes', { p_id: id, p_text: text })); },
    async meetingTitle(id, title) { ok(await sb.rpc('mg_meeting_title', { p_id: id, p_title: title })); },
    async meetingItemAdd(id, kind, body, options) { return ok(await sb.rpc('mg_meeting_item_add', { p_id: id, p_kind: kind, p_body: body, p_options: options || null })); },
    async meetingItemDone(item, done) { ok(await sb.rpc('mg_meeting_item_done', { p_item: item, p_done: !!done })); },
    async meetingItemDel(item) { ok(await sb.rpc('mg_meeting_item_del', { p_item: item })); },
    async meetingVote(item, choice) { ok(await sb.rpc('mg_meeting_vote', { p_item: item, p_choice: choice })); },
    // 회의 채널: 누가 보고 있는지·통화 중인지(presence) + 통화 연결 신호(WebRTC)를 주고받는다. 권한은 회의에 들어갈 수 있는 사람만
    meetingRoom(id, on) {
      const ch = sb.channel('mg-m:' + id, { config: { private: true, presence: { key: me.id } } });
      let ready = false, meta = null;
      const push = () => { if (ready && meta) ch.track({ ...meta, at: Date.now() }).catch(() => {}); };
      ch.on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState(), out = {};
        for (const [k, v] of Object.entries(st)) out[k] = v[v.length - 1] || {};
        on.peers(out);
      })
        .on('broadcast', { event: 'rtc' }, ({ payload }) => { if (payload?.to === me.id && payload.from !== me.id) on.signal(payload.from, payload.data); })
        .subscribe(s => { if (s === 'SUBSCRIBED') { ready = true; push(); } on.status?.(s); });
      return {
        set(m) { meta = m; push(); },
        signal(to, data) { ch.send({ type: 'broadcast', event: 'rtc', payload: { from: me.id, to, data } }); },
        close() { ch.untrack().catch(() => {}); sb.removeChannel(ch); },
      };
    },
    // 단톡방 채널: 입력 중 · 읽음 (채널 권한은 방에 있는 사람만)
    groupRoom(g, on) {
      const ch = sb.channel('mg-g:' + g, { config: { private: true } });
      ch.on('broadcast', { event: 'typing' }, ({ payload }) => { if (payload.from !== me.id) on.typing(payload.from, payload.on); })
        .on('broadcast', { event: 'read' }, ({ payload }) => { if (payload.from !== me.id) on.read(payload.from, payload.at); })
        .subscribe();
      return {
        typing(v) { ch.send({ type: 'broadcast', event: 'typing', payload: { from: me.id, on: v } }); },
        read(at) { ch.send({ type: 'broadcast', event: 'read', payload: { from: me.id, at } }); },
        close() { sb.removeChannel(ch); },
      };
    },
  };
}

/* ---------------- 미리보기(데모) ---------------- */
export function createDemoApi() {
  const now = Date.now();
  const t = m => new Date(now - m * 60000).toISOString();
  const me = { id: 'me', email: 'demo@example.com', user_metadata: { full_name: '나', avatar_url: '' } };
  const people = [
    { id: 'me', display_name: '눈사람 하나', bio: '겨울이 제일 좋아요', status: 'active', fav_song: '아이유 - 겨울잠', hobbies: ['산책', '사진', '베이킹'], tastes: { season: '겨울', drink: '핫초코', mbti: 'INFP' } },
    { id: 'u1', display_name: '서윤', bio: '귤 까먹는 중', status: 'active', cover: 'blossom', mood_icon: 'snowflake', mood_text: '눈 오는 거 구경 중', fav_song: '성시경 - 눈의 꽃', hobbies: ['산책', '뜨개질', '보드게임', '베이킹'], tastes: { food: '떡볶이', drink: '핫초코', season: '겨울', color: '라벤더', mbti: 'ENFP', movie: '러브레터' } },
    { id: 'u2', display_name: '도현', bio: '첫눈 오면 연락해', status: 'active', mood_icon: 'book', mood_text: null, fav_song: 'Wham! - Last Christmas', hobbies: ['축구', '게임'], tastes: { food: '치킨', season: '여름' } },
    { id: 'u3', display_name: '하린', bio: '꽃 키우는 사람', status: 'active', avatar_url: 'mg:bunny:mint', hobbies: ['식물 키우기', '사진'], tastes: { place: '식물원', color: '연두' } },
    { id: 'u4', display_name: '지우', bio: '', status: 'active', is_private: true },
    { id: 'u5', display_name: '민준', bio: '사진 찍는 걸 좋아해요', status: 'active', avatar_url: 'mg:fox:butter', location: '부산', created_at: t(200) },
  ].map(p => ({ avatar_url: null, cover: null, last_seen_at: t(3), created_at: t(9000), fav_song: null, hobbies: [], tastes: {}, is_private: false, birthday: null, location: null, job: null, link: null, ...p }));
  Object.assign(people[0], { birthday: '12-24', location: '서울', job: '대학생', link: 'https://example.com' });
  Object.assign(people[1], { birthday: '01-15', location: '제주', job: '디자이너' });
  // 데모용 손글씨: 하트와 물결
  const heartPts = []; for (let a = 0; a <= Math.PI * 2 + .01; a += .12) { const x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a); heartPts.push(Math.round(300 + x * 6), Math.round(170 - y * 6)); }
  const wave = []; for (let x = 120; x <= 480; x += 12) wave.push(x, Math.round(320 + Math.sin(x / 22) * 12));
  const demoInk = { v: 1, w: 600, h: 400, s: [{ c: '#e77fa6', w: 6, p: heartPts }, { c: '#6f9be8', w: 4, p: wave }] };
  let letters = [
    { id: 'l1', sender_id: 'u1', recipient_id: 'me', kind: 'letter', style: 'blossom', body: '올 한 해 정말 고마웠어!\n힘들 때마다 옆에 있어줘서 든든했어. 내년에도 같이 웃자', created_at: t(40), read_at: null },
    { id: 'l2', sender_id: 'u3', recipient_id: 'me', kind: 'flower', style: 'tulip', body: '네 생각나서 튤립 한 송이', created_at: t(300), read_at: t(200) },
    { id: 'l3', sender_id: 'u2', recipient_id: 'me', kind: 'rainbow', style: 'snow', body: '시험 끝난 기념 무지개!', created_at: t(900), read_at: t(800) },
    { id: 'l4', sender_id: 'u4', recipient_id: 'me', kind: 'heart', style: 'snow', body: null, created_at: t(1500), read_at: t(1400) },
    { id: 'l5', sender_id: 'u1', recipient_id: 'me', kind: 'flower', style: 'cosmos', body: null, created_at: t(2000), read_at: t(1900) },
    { id: 'l6', sender_id: 'u2', recipient_id: 'me', kind: 'flower', style: 'daisy', body: null, created_at: t(2600), read_at: t(2500) },
    { id: 'l7', sender_id: 'me', recipient_id: 'u2', kind: 'letter', style: 'night', body: '2026년도 수고 많았어. 내년엔 같이 눈썰매 타러 가자!', created_at: t(100), read_at: null },
    { id: 'l8', sender_id: 'u3', recipient_id: 'me', kind: 'heart', style: 'snow', body: '늘 고마워', created_at: t(3000), read_at: t(2900) },
    { id: 'l9', sender_id: 'u4', recipient_id: 'me', kind: 'flower', style: 'rose', body: null, created_at: t(3500), read_at: t(3400) },
    { id: 'l11', sender_id: 'u3', recipient_id: 'me', kind: 'letter', style: 'mint', body: null, ink: demoInk, created_at: t(700), read_at: t(650) },
    { id: 'l12', sender_id: 'u2', recipient_id: 'me', kind: 'flower', style: 'camellia', body: '한겨울의 동백', created_at: t(5000), read_at: t(4900) },
    { id: 'l13', sender_id: 'me', recipient_id: 'u1', kind: 'letter', style: 'snow', body: '새해 첫 편지! 2027년에도 잘 부탁해', created_at: t(20), read_at: null, deliver_at: new Date(new Date().getFullYear() + 1, 0, 1).toISOString(), delivered: false },
    // 잠시 뒤 도착하는 예약 편지 (도착 전에는 받는 사람에게 보이지 않음)
    { id: 'l10', sender_id: 'u1', recipient_id: 'me', kind: 'letter', style: 'lavender', body: '예약해 둔 편지가 도착했어!\n이 편지는 미리 써 두고 지금 이 시간에 맞춰 보냈어. 올해의 마지막 겨울도 따뜻하게 보내', created_at: t(600), read_at: null, deliver_at: new Date(now + 25000).toISOString(), delivered: false },
  ].map(l => ({ deliver_at: l.created_at, delivered: true, ink: null, ...l }));
  const visible = l => !(l.recipient_id === 'me' && !l.delivered);
  const lite = l => ({ ...l, ink: undefined, ink_v: l.ink ? 1 : null });
  let gardenData = {};
  let multi = { profiles: [{ id: 'mp1', display_name: '눈사람', avatar_url: null, bio: '조용히 겨울잠 자는 중', created_at: t(500) }], members: [{ viewer_id: 'u4', profile_id: 'mp1' }] };
  let album = [{ letter_id: 'l2', note: '하린이가 준 첫 꽃', created_at: t(190) }, { letter_id: 'l1', note: null, created_at: t(30) }];
  let groups = [{ id: 'g1', name: '연말 모임', owner_id: 'me', members: ['me', 'u1', 'u2', 'u3'].map(u => ({ user_id: u, joined_at: t(3000), last_read_at: u === 'me' ? t(60) : u === 'u3' ? t(50) : t(1) })) }];
  let gmsgs = [
    { id: 'gm1', group_id: 'g1', sender_id: 'me', kind: 'system', body: '눈사람 하나님이 도현님, 서윤님, 하린님을 초대했어요', created_at: t(3000) },
    { id: 'gm2', group_id: 'g1', sender_id: 'u2', kind: 'msg', body: '31일에 다 같이 모이는 거 맞지?', created_at: t(70) },
    { id: 'gm3', group_id: 'g1', sender_id: 'u3', kind: 'msg', body: '', file_path: 'demo-file', file_name: '연말 모임 장소 후보.hwp', file_size: 48230, created_at: t(55) },
    { id: 'gm4', group_id: 'g1', sender_id: 'u1', kind: 'msg', body: '나 케이크 사 갈게! @눈사람 하나 너는 뭐 가져올 거야?', mentions: ['me'], created_at: t(12) },
    { id: 'gm6', group_id: 'g1', sender_id: 'u3', kind: 'msg', body: '응 맞아! 7시에 보자', reply_to: 'gm2', created_at: t(11) },
    { id: 'gm5', group_id: 'g1', sender_id: 'u2', kind: 'msg', body: '', file_path: 'demo-song', file_name: '캐럴 메들리.mp3', file_size: 3482112, created_at: t(10) },
    { id: 'gm7', group_id: 'g1', sender_id: 'me', kind: 'bot', body: '모임까지 23일 남았어요! 회비는 31일 전까지 보내 주세요', created_at: t(8) },
  ];
  let bots = [{ id: 'b1', group_id: 'g1', body: '모임까지 얼마 안 남았어요! 회비는 31일 전까지 보내 주세요', next_at: new Date(new Date().setHours(9, 0, 0, 0) + 864e5).toISOString(), repeat: 'daily' }];
  const inquiries = [{ id: 'q1', user_id: 'u2', user_name: '도현', user_status: 'active', kind: 'idea', body: '정원 타임랩스를 친구 정원에서도 볼 수 있으면 좋겠어요!', meta: { app: 'Memory Garden 1.3.1' }, status: 'open', answer: null, created_at: new Date(Date.now() - 3 * 3600e3).toISOString(), closed_at: null }];
  const adminReports = [{ id: 'r1', reporter_id: 'u3', reporter_name: '하린', target_id: 'u2', target_name: '도현', reason: 'spam', detail: '같은 광고 링크를 계속 보내요', status: 'open', created_at: t(90), closed_at: null,
    evidence: [{ id: 'dm-x1', from: 'u2', body: '지금 가입하면 선물 드려요 → 링크', at: t(95), image: null, file: null, group: null }, { id: 'dm-x2', from: 'u3', body: '이거 뭐야?', at: t(94), image: null, file: null, group: null }] }];
  const adminLog = [];
  const admins = new Set(['me', 'u3']);
  const otherBlocks = [{ blocker: 'u2', blocked: 'u4', created_at: t(400) }];
  const banned = [{ user_id: '3f1c2b9e-0d4a-4c7e-9a51-2b8e6f0c7d13', created_at: t(4000), has_profile: false }];
  const sys = (g, body) => { const m = { id: 'gm' + id++, group_id: g, sender_id: 'me', kind: 'system', body, created_at: new Date().toISOString() }; gmsgs.push(m); setTimeout(() => h.groupMessage?.(m), 30); };
  const nameOf = u => people.find(p => p.id === u)?.display_name + '님';
  const groupHooks = {};
  let meetings = [{ id: 'm0', group_id: 'g1', a: null, b: null, title: '연말 모임 장소 정하기', minutes: '· 날짜: 12월 28일 토요일 저녁\n· 장소 후보: 홍대 보드게임 카페, 성수 파스타집\n· 회비 1인 3만 원', host: 'u1', minutes_by: 'u1', minutes_at: t(2900), started_at: t(2950), ended_at: t(2880) }];
  let mItems = [{ id: 'mi0', meeting_id: 'm0', kind: 'agenda', body: '모임 날짜 정하기', options: null, done: true, created_by: 'u1', created_at: t(2945) },
    { id: 'mi1', meeting_id: 'm0', kind: 'vote', body: '장소는 어디로 할까요?', options: ['보드게임 카페', '파스타집'], done: true, created_by: 'u1', created_at: t(2940) }];
  let mVotes = [{ item_id: 'mi1', meeting_id: 'm0', user_id: 'u1', choice: 0 }, { item_id: 'mi1', meeting_id: 'm0', user_id: 'u2', choice: 0 }, { item_id: 'mi1', meeting_id: 'm0', user_id: 'me', choice: 1 }];
  let msgs = [
    { id: 'm1', sender_id: 'u1', recipient_id: 'me', body: '편지 받았어?', created_at: t(38), read_at: null },
    { id: 'm2', sender_id: 'u1', recipient_id: 'me', body: '연말에 다 같이 모이자!', created_at: t(37), read_at: null },
    { id: 'm3', sender_id: 'me', recipient_id: 'u2', body: '눈 온다!! 밖에 봐봐', created_at: t(1500), read_at: t(1490) },
    { id: 'm4', sender_id: 'u2', recipient_id: 'me', body: '헐 진짜네', created_at: t(1489), read_at: t(1480) },
    { id: 'm5', sender_id: 'me', recipient_id: 'u2', body: '사진 찍어서 보내줄게', created_at: t(1488), read_at: null },
  ];
  for (let i = 0; i < 90; i++) msgs.push({ id: 'old' + i, sender_id: i % 3 ? 'u1' : 'me', recipient_id: i % 3 ? 'me' : 'u1', body: `지난 이야기 ${i + 1}`, created_at: t(20000 - i * 60), read_at: t(19000) });
  let h = {};
  const timers = new Map(); // 데모: 사라지는 메시지 타이머 (상대 → 초)
  const vanish = m => {
    const t = timers.get(m.sender_id === 'me' ? m.recipient_id : m.sender_id) || 0;
    if (!t) return m;
    m.expires_at = new Date(Date.now() + t * 1000).toISOString();
    setTimeout(() => { if (msgs.includes(m)) { msgs = msgs.filter(x => x !== m); h.messageDelete?.({ id: m.id }); } }, t * 1000);
    return m;
  };
  // 데모: 서윤·하린은 커플, 도현이 나에게 커플 공개를 신청해 둔 상태
  let couples = [
    { id: 'c1', a: 'u1', b: 'u3', status: 'accepted', created_at: t(9000), accepted_at: t(8900) },
    { id: 'c2', a: 'u2', b: 'me', status: 'pending', created_at: t(30), accepted_at: null },
  ];
  const reports = [];
  let blocks = [];
  const isBlocked = u => blocks.some(b => b.blocked === u);
  // 데모: 서윤과는 서로 팔로우, 도현이 나를 팔로우, 나는 하린을 팔로우. 서윤은 친한 친구
  let follows = [['u1', 'me'], ['me', 'u1'], ['u2', 'me'], ['me', 'u3'], ['u1', 'u3'], ['u3', 'u1'], ['u4', 'u1'], ['u2', 'u3']].map(([a, b], i) => ({ follower: a, followee: b, created_at: t(5000 - i * 100) }));
  let close = ['u1'];
  let guestbook = [
    { id: 'g1', owner: 'me', author: 'u1', body: '정원 너무 예쁘다! 올해도 고마웠어 ❄', created_at: t(300) },
    { id: 'g2', owner: 'me', author: 'u3', body: '꽃 잘 받았어~ 새해 복 많이 받아', created_at: t(2000) },
    { id: 'g3', owner: 'u1', author: 'u3', body: '서윤아 내일 귤 들고 갈게', created_at: t(900) },
  ];
  let id = 100;
  // 데모: 게시물 · 숏폼 · 댓글 · 알림 (사진은 그 자리에서 그린 그림)
  const art = (a, b, shape) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 ${shape === 'tall' ? 700 : 400}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>`
    + (shape === 'snow' ? '<circle cx="200" cy="270" r="80" fill="#fff"/><circle cx="200" cy="160" r="55" fill="#fff"/><circle cx="182" cy="150" r="6" fill="#3b3350"/><circle cx="218" cy="150" r="6" fill="#3b3350"/><path d="M200 165l26 7-26 7z" fill="#f29a4a"/>'
      : shape === 'tree' ? '<path d="M200 70l90 150h-50l70 110H110l70-110h-50z" fill="#4fae86"/><rect x="185" y="330" width="30" height="40" fill="#b0866a"/><circle cx="200" cy="70" r="14" fill="#f4c27a"/>'
      : shape === 'cake' ? '<rect x="110" y="200" width="180" height="110" rx="16" fill="#fff"/><rect x="110" y="240" width="180" height="18" fill="#f5a3c2"/><rect x="195" y="150" width="10" height="50" fill="#f4c27a"/><circle cx="200" cy="140" r="9" fill="#f29a4a"/>'
      : shape === 'tall' ? '<circle cx="200" cy="300" r="120" fill="#fff" opacity=".85"/><circle cx="160" cy="280" r="10" fill="#3b3350"/><circle cx="240" cy="280" r="10" fill="#3b3350"/><path d="M175 330q25 22 50 0" stroke="#3b3350" stroke-width="8" fill="none" stroke-linecap="round"/>'
      : '<circle cx="120" cy="120" r="40" fill="#fff" opacity=".7"/><circle cx="290" cy="260" r="70" fill="#fff" opacity=".5"/>') + '</svg>');
  const files = {
    'demo/p1a.webp': art('#bfe3ff', '#e8f2ff', 'snow'), 'demo/p1b.webp': art('#c8f0dc', '#f2fff7', 'tree'), 'demo/p1c.webp': art('#ffe0ec', '#fff5f8', 'cake'),
    'demo/p2a.webp': art('#ffe3c2', '#fff3e0', 'sky'), 'demo/p4a.webp': art('#e3dcff', '#f6f3ff', 'tree'), 'demo/p5a.webp': art('#d6ecff', '#f2f8ff', 'sky'),
    'demo/s1p.webp': art('#9fc8ff', '#e3dcff', 'tall'), 'demo/s2p.webp': art('#ffc3d6', '#ffe9c7', 'tall'), 'demo/s3p.webp': art('#b4ead0', '#e2f6ff', 'tall'),
  };
  let posts = [
    { id: 'p1', author: 'u1', kind: 'post', body: '첫눈 온 날 만든 눈사람 ⛄\n#첫눈 #겨울 #눈사람', media: ['demo/p1a.webp', 'demo/p1b.webp', 'demo/p1c.webp'], visibility: 'all', created_at: t(25) },
    { id: 's1', author: 'u3', kind: 'short', body: '눈 오는 식물원 산책 #겨울', media: ['demo/s1.mp4'], poster: 'demo/s1p.webp', duration: 14, visibility: 'all', created_at: t(60) },
    { id: 'p2', author: 'u2', kind: 'post', body: '시험 끝!! 오늘은 푹 잔다 😴', media: ['demo/p2a.webp'], visibility: 'followers', created_at: t(180) },
    { id: 'p3', author: 'u1', kind: 'post', body: '친한 친구들한테만 ✨ 다음 주에 다 같이 귤 따러 갈 사람?', media: [], visibility: 'close', created_at: t(240) },
    { id: 's2', author: 'u1', kind: 'short', body: '케이크 만들기 1분 요약 #베이킹', media: ['demo/s2.mp4'], poster: 'demo/s2p.webp', duration: 42, visibility: 'all', created_at: t(400) },
    { id: 'p4', author: 'me', kind: 'post', body: '올해 정원 꾸미기 완성 🌷 #정원 #겨울', media: ['demo/p4a.webp'], visibility: 'all', created_at: t(700) },
    { id: 'p5', author: 'u5', kind: 'post', body: '부산 바다 노을. 다들 오늘 하루도 수고했어요', media: ['demo/p5a.webp'], visibility: 'all', created_at: t(900) },
    { id: 's3', author: 'u5', kind: 'short', body: '광안리 산책 #바다', media: ['demo/s3.mp4'], poster: 'demo/s3p.webp', duration: 25, visibility: 'all', created_at: t(1300) },
    { id: 'p6', author: 'u4', kind: 'post', body: '비공개 계정 글', media: [], visibility: 'all', created_at: t(100) },
  ].map(p => ({ poster: null, duration: null, edited_at: null, ...p, tags: [...new Set([...p.body.matchAll(/#([0-9A-Za-z가-힣_]{1,30})/g)].map(m => m[1].toLowerCase()))] }));
  let likes = [['p1', 'u3'], ['p1', 'u2'], ['p1', 'me'], ['s1', 'u1'], ['p4', 'u1'], ['p4', 'u3'], ['p5', 'u1'], ['s2', 'u3']].map(([post_id, user_id]) => ({ post_id, user_id, created_at: t(20) }));
  let saves = [{ post_id: 's1', user_id: 'me', created_at: t(50) }];
  let comments = [
    { id: 'c1', post_id: 'p1', author: 'u3', parent_id: null, body: '눈사람 너무 귀여워!!', created_at: t(22) },
    { id: 'c2', post_id: 'p1', author: 'u1', parent_id: 'c1', body: '그치 ㅎㅎ 코는 당근이야', created_at: t(20) },
    { id: 'c3', post_id: 'p4', author: 'u1', parent_id: null, body: '정원 예쁘다 🌷', created_at: t(600) },
  ];
  let freqs = [{ requester: 'u5', target: 'me', created_at: t(15) }];
  let notifs = [
    { id: 'n1', actor: 'u5', kind: 'follow_request', post_id: null, comment_id: null, created_at: t(15), read_at: null },
    { id: 'n2', actor: 'u1', kind: 'comment', post_id: 'p4', comment_id: 'c3', created_at: t(600), read_at: null, comment: { body: '정원 예쁘다 🌷' } },
    { id: 'n3', actor: 'u3', kind: 'like', post_id: 'p4', comment_id: null, created_at: t(650), read_at: t(600) },
    { id: 'n4', actor: 'u2', kind: 'follow', post_id: null, comment_id: null, created_at: t(4400), read_at: t(4000) },
  ];
  const isFollowing = (a, b) => follows.some(f => f.follower === a && f.followee === b);
  const canSee = p => p.author === 'me' || (!isBlocked(p.author) && (p.visibility === 'close' ? (p.author === 'u1')
    : (p.visibility === 'followers' || people.find(x => x.id === p.author)?.is_private) ? isFollowing('me', p.author) : true));
  const full = p => ({ ...p, likes: likes.filter(l => l.post_id === p.id && !isBlocked(l.user_id)).length, comments: comments.filter(c => c.post_id === p.id && !isBlocked(c.author)).length,
    liked: likes.some(l => l.post_id === p.id && l.user_id === 'me'), saved: saves.some(x => x.post_id === p.id && x.user_id === 'me') });
  let crushes = [], crushAdds = 0;
  // 데모 일정: 이번 달 며칠에 몇 개
  const dd = n => { const d = new Date(Date.now() + n * 86400e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let events = [
    { id: 'e1', owner: 'me', partner: 'u1', title: '서윤이랑 영화', day: dd(2), at: '19:30:00', note: '팝콘은 내가 살게', remind: 30, created_at: t(300) },
    { id: 'e2', owner: 'me', partner: null, title: '기말 과제 제출', day: dd(5), at: '23:59:00', note: null, remind: 1440, created_at: t(900) },
    { id: 'e3', owner: 'u3', partner: 'me', title: '도현 생일 파티 준비', day: dd(9), at: null, note: null, remind: 0, created_at: t(2000) },
  ];
  // 데모: 알림 시각이 10분 안이면 그때 알림함에 넣는다 (서버에서는 pg_cron 이 매분 확인)
  const remindTimers = new Map();
  const remindLater = e => {
    clearTimeout(remindTimers.get(e.id));
    if (e.remind == null) return;
    const [y, mo, d] = e.day.split('-').map(Number), [h, mi] = (e.at || '09:00').split(':').map(Number);
    const ms = new Date(y, mo - 1, d, h, mi).getTime() - e.remind * 60000 - Date.now();
    if (ms > -60000 && ms < 10 * 60000) remindTimers.set(e.id, setTimeout(() => events.includes(e) && pushNotif({ actor: 'me', kind: 'event', event_id: e.id, event: { title: e.title, day: e.day, at: e.at } }), Math.max(0, ms)));
  };
  const pushNotif = n => { const x = { id: 'n' + id++, post_id: null, comment_id: null, created_at: new Date().toISOString(), read_at: null, user_id: 'me', ...n }; notifs.unshift(x); h.notification?.(x); };
  const wait = (v, ms = 120) => new Promise(r => setTimeout(() => r(v), ms));
  return {
    demo: true,
    async session() { return me; },
    onAuth() {},
    signIn() { location.reload(); },
    signOut() { location.href = location.pathname; },
    async myProfile() { return people[0]; },
    async guardianStatus() { return null; },
    async join() { return people[0]; },
    async updateProfile(p) { Object.assign(people[0], p); return people[0]; },
    async touch() {},
    async profiles() { return wait(people.slice()); },
    async uploadAvatar(blob) { return wait(await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); }), 300); },
    async removeAvatar() {},
    async multi() { return wait(JSON.parse(JSON.stringify(multi))); },
    async saveMulti(mp, viewers) {
      let saved = multi.profiles.find(x => x.id === mp.id);
      if (!saved) { if (multi.profiles.length >= 3) throw new Error('멀티프로필은 3개까지 만들 수 있어요'); saved = { id: 'mp' + id++, created_at: new Date().toISOString() }; multi.profiles.push(saved); }
      Object.assign(saved, { display_name: mp.display_name, avatar_url: mp.avatar_url || null, bio: mp.bio || null });
      multi.members = multi.members.filter(m => m.profile_id !== saved.id && !viewers.includes(m.viewer_id)).concat(viewers.map(v => ({ viewer_id: v, profile_id: saved.id })));
      return wait({ ...saved });
    },
    async deleteMulti(i) { multi.profiles = multi.profiles.filter(x => x.id !== i); multi.members = multi.members.filter(m => m.profile_id !== i); },
    async letters() { return wait(letters.filter(visible).map(lite)); },
    async sendLetter(l) {
      if (isBlocked(l.to)) throw new Error('new row violates row-level security policy');
      const nowIso = new Date().toISOString();
      const later = l.deliverAt && new Date(l.deliverAt) > Date.now() + 5000;
      const r = { id: 'l' + id++, sender_id: 'me', recipient_id: l.to, kind: l.kind, body: l.body || null, style: l.style, ink: l.ink || null, created_at: nowIso, read_at: null, deliver_at: later ? l.deliverAt : nowIso, delivered: !later };
      letters.unshift(r);
      if (later) return wait(lite(r));
      setTimeout(() => { const at = new Date().toISOString(); const n = { id: 'l' + id++, sender_id: l.to, recipient_id: 'me', kind: 'heart', style: 'snow', body: '고마워!', created_at: at, deliver_at: at, delivered: true, read_at: null }; letters.unshift(n); h.letter?.(lite(n)); }, 3500);
      return wait(lite(r));
    },
    async letterInk(i) { return wait(letters.find(x => x.id === i)?.ink || null); },
    async cancelLetter(i) { const n = letters.length; letters = letters.filter(x => !(x.id === i && !x.delivered)); return letters.length < n; },
    async garden() { return wait(JSON.parse(JSON.stringify(gardenData))); },
    async saveGarden(d) { gardenData = JSON.parse(JSON.stringify(d)); return wait(null, 200); },
    async album() { return wait(album.slice()); },
    async albumAdd(letterId, note) { album = album.filter(a => a.letter_id !== letterId); const a = { letter_id: letterId, note: note || null, created_at: new Date().toISOString() }; album.unshift(a); return wait(a); },
    async albumRemove(letterId) { album = album.filter(a => a.letter_id !== letterId); },
    async markLetterRead(i) { const l = letters.find(x => x.id === i); if (l) l.read_at ||= new Date().toISOString(); },
    async hideLetter(i) { letters = letters.filter(x => x.id !== i); },
    async couples() { return wait(couples.map(c => ({ ...c }))); },
    async coupleRequest(partner) {
      if (couples.some(c => c.status === 'accepted' && [c.a, c.b].includes('me'))) throw new Error('이미 커플로 공개되어 있어요');
      if (couples.some(c => c.status === 'accepted' && [c.a, c.b].includes(partner))) throw new Error('상대가 이미 다른 사람과 커플로 공개되어 있어요');
      if (couples.some(c => [c.a, c.b].includes('me') && [c.a, c.b].includes(partner))) throw new Error('이미 신청이 오가고 있어요');
      couples = couples.filter(c => !(c.a === 'me' && c.status === 'pending'));
      const c = { id: 'c' + id++, a: 'me', b: partner, status: 'pending', created_at: new Date().toISOString(), accepted_at: null };
      couples.push(c); h.couples?.({});
      // 데모: 상대가 4초 뒤 수락
      setTimeout(() => { if (couples.includes(c)) { c.status = 'accepted'; c.accepted_at = new Date().toISOString(); couples = couples.filter(x => x === c || x.status === 'accepted' || ![x.a, x.b].some(v => [c.a, c.b].includes(v))); h.couples?.({ eventType: 'UPDATE', new: c }); } }, 4000);
      return wait(null, 200);
    },
    async coupleRespond(cid, accept) {
      const c = couples.find(x => x.id === cid && x.b === 'me' && x.status === 'pending');
      if (!c) throw new Error('이미 처리된 신청이에요');
      if (!accept) couples = couples.filter(x => x !== c);
      else {
        if (couples.some(x => x.status === 'accepted' && [x.a, x.b].some(v => [c.a, c.b].includes(v)))) throw new Error('둘 중 한 사람이 이미 커플로 공개되어 있어요');
        c.status = 'accepted'; c.accepted_at = new Date().toISOString();
        couples = couples.filter(x => x === c || x.status === 'accepted' || ![x.a, x.b].some(v => [c.a, c.b].includes(v)));
      }
      return wait(null, 200);
    },
    async coupleEnd(cid) { couples = couples.filter(x => !(x.id === cid && [x.a, x.b].includes('me'))); return wait(null, 200); },
    async report(target, reason, detail) { reports.push({ target, reason, detail, at: Date.now() }); return wait(null, 300); },
    async inquirySend(kind, body, meta) {
      const row = { id: 'q' + Date.now(), user_id: 'me', user_name: '나', user_status: 'active', kind, body, meta, status: 'open', answer: null, created_at: new Date().toISOString(), closed_at: null };
      inquiries.unshift(row); return wait(row.id, 300);
    },
    async myInquiries() { return wait(inquiries.filter(q => q.user_id === 'me').map(q => ({ ...q })), 200); },
    async blocks() { return wait(blocks.map(b => ({ ...b }))); },
    async block(target) {
      if (!blocks.some(b => b.blocked === target)) blocks.unshift({ blocked: target, created_at: new Date().toISOString() });
      follows = follows.filter(f => !([f.follower, f.followee].includes('me') && [f.follower, f.followee].includes(target)));
      close = close.filter(v => v !== target);
      guestbook = guestbook.filter(g => !([g.owner, g.author].includes('me') && [g.owner, g.author].includes(target)));
      couples = couples.filter(c => !([c.a, c.b].includes('me') && [c.a, c.b].includes(target)));
      return wait(null, 250);
    },
    async unblock(target) { blocks = blocks.filter(b => b.blocked !== target); return wait(null, 250); },
    async social() { return wait({ follows: follows.map(f => ({ ...f })), close: close.slice() }); },
    async follow(x) {
      if (isBlocked(x)) throw new Error('new row violates row-level security policy');
      if (people.find(p => p.id === x)?.is_private) throw new Error('new row violates row-level security policy');
      if (!follows.some(f => f.follower === 'me' && f.followee === x)) follows.push({ follower: 'me', followee: x, created_at: new Date().toISOString() });
      // 데모: 민준은 팔로우하면 곧 맞팔로우해 준다
      if (x === 'u5') setTimeout(() => { if (!follows.some(f => f.follower === 'u5' && f.followee === 'me')) { const f = { follower: 'u5', followee: 'me', created_at: new Date().toISOString() }; follows.push(f); h.follow?.(f); pushNotif({ actor: 'u5', kind: 'follow' }); } }, 2500);
      return wait(null, 150);
    },
    async unfollow(x) { follows = follows.filter(f => !(f.follower === 'me' && f.followee === x)); return wait(null, 150); },
    async removeFollower(x) { follows = follows.filter(f => !(f.follower === x && f.followee === 'me')); return wait(null, 150); },
    async closeAdd(x) { if (!close.includes(x)) close.push(x); return wait(null, 100); },
    async closeRemove(x) { close = close.filter(v => v !== x); return wait(null, 100); },
    async guestbook(owner) { return wait(guestbook.filter(g => g.owner === owner && (g.author === 'me' || !isBlocked(g.author))).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(g => ({ ...g }))); },
    async guestbookWrite(owner, body) {
      if (isBlocked(owner)) throw new Error('new row violates row-level security policy');
      const g = { id: 'g' + id++, owner, author: 'me', body: body.trim().slice(0, 200), created_at: new Date().toISOString() };
      guestbook.push(g);
      return wait({ ...g }, 200);
    },
    async guestbookDelete(gid) { guestbook = guestbook.filter(g => !(g.id === gid && (g.author === 'me' || g.owner === 'me'))); return wait(null, 150); },
    async myInvite() { return wait('demo1234'); },
    async invitedCount() { return wait(1); },
    async useInvite(code) { if (code === 'demo1234') throw new Error('내 초대 링크예요'); return wait({ r_id: 'u2', r_name: '도현', r_new: true }); },
    async wrapped(year) {
      const inY = d => new Date(d).getFullYear() === year;
      const L = letters.filter(l => (l.delivered ?? true) && inY(l.deliver_at || l.created_at));
      const M = msgs.filter(m => inY(m.created_at));
      const by = (arr, f) => arr.reduce((o, x) => (o[f(x)] = (o[f(x)] || 0) + 1, o), {});
      const partner = x => x.sender_id === 'me' ? x.recipient_id : x.sender_id;
      const months = Array(12).fill(0);
      [...L.map(l => l.deliver_at || l.created_at), ...M.map(m => m.created_at)].forEach(d => months[new Date(d).getMonth()]++);
      return wait({
        year,
        got: by(L.filter(l => l.recipient_id === 'me'), l => l.kind),
        sent: by(L.filter(l => l.sender_id === 'me'), l => l.kind),
        flowers: [...new Set(letters.filter(l => l.recipient_id === 'me' && l.kind === 'flower').map(l => l.style))],
        messages: M.length, photos: M.filter(m => m.image_path || m.image_local).length,
        top: Object.entries(by(M, partner)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, n]) => ({ id, n })),
        friends: new Set([...M, ...L].map(partner)).size, months,
      }, 300);
    },
    async conversations() {
      const map = new Map();
      for (const m of msgs) {
        const p = m.sender_id === 'me' ? m.recipient_id : m.sender_id;
        const c = map.get(p) || { partner_id: p, unread: 0 };
        if (!c.last_at || m.created_at > c.last_at) Object.assign(c, { last_body: m.body || (m.image_path ? '사진' : '파일: ' + m.file_name), last_at: m.created_at, last_from_me: m.sender_id === 'me' });
        if (m.recipient_id === 'me' && !m.read_at) c.unread++;
        map.set(p, c);
      }
      return wait([...map.values()]);
    },
    async messagesWith(p, before) {
      const all = msgs.filter(m => ((m.sender_id === p && m.recipient_id === 'me') || (m.sender_id === 'me' && m.recipient_id === p)) && (!before || m.created_at < before))
        .sort((a, b) => a.created_at.localeCompare(b.created_at));
      return wait(all.slice(-60));
    },
    markLeft() {},
    async uploadChat(folder, blob) { return wait(URL.createObjectURL(blob), 400); },
    async chatImageUrls(paths) { return Object.fromEntries(paths.map(p => [p, p])); },
    // 미리보기 파일: data: 주소는 보안 정책(CSP)이 재생을 막으므로 blob: 주소로
    async chatFileUrl(path) { return path.startsWith('blob:') ? path : URL.createObjectURL(new Blob(['Memory Garden demo file'], { type: 'application/octet-stream' })); },
    async removeChatFile() {},
    async dmTimers() { return [...timers].map(([partner, ttl]) => ({ partner, ttl, set_by: 'me' })); },
    async setDmTimer(p, ttl) {
      if (isBlocked(p)) throw new Error('지금은 이 친구와 대화할 수 없어요');
      timers.set(p, ttl); setTimeout(() => h.dmTimer?.({ partner: p, ttl, set_by: 'me' }), 30);
    },
    async cleanTrash() { return 0; },
    async feed({ mode = 'all', before = null, author = null, tag = null, limit = 18 } = {}) {
      let l = posts.filter(canSee).filter(p => (!before || p.created_at < before) && (!author || p.author === author));
      if (mode === 'following') l = l.filter(p => p.author === 'me' || isFollowing('me', p.author));
      else if (mode === 'shorts') l = l.filter(p => p.kind === 'short');
      else if (mode === 'posts') l = l.filter(p => p.kind === 'post');
      else if (mode === 'tag') l = l.filter(p => p.tags.includes(String(tag).toLowerCase()));
      else if (mode === 'saved') l = l.filter(p => saves.some(x => x.post_id === p.id && x.user_id === 'me'));
      return wait(l.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit).map(full), 200);
    },
    async post(pid) { const p = posts.find(x => x.id === pid); return wait(p && canSee(p) ? full(p) : null); },
    async postCounts(u) { return { posts: posts.filter(p => p.author === u && p.kind === 'post').length, shorts: posts.filter(p => p.author === u && p.kind === 'short').length }; },
    async uploadPostFile(blob, ext) { const path = `me/${Date.now().toString(36)}${id++}.${ext}`; files[path] = URL.createObjectURL(blob); return wait(path, 250); },
    async removePostFiles() {},
    async postUrls(paths) { return Object.fromEntries(paths.filter(p => files[p]).map(p => [p, files[p]])); },
    async createPost(p) {
      if (posts.filter(x => x.author === 'me' && Date.now() - new Date(x.created_at) < 864e5).length >= 30) throw new Error('오늘은 게시물을 더 올릴 수 없어요');
      const x = { id: 'p' + id++, author: 'me', kind: p.kind, body: (p.body || '').trim(), media: p.media || [], poster: p.poster || null, duration: p.duration || null, visibility: p.visibility, created_at: new Date().toISOString(), edited_at: null };
      x.tags = [...new Set([...x.body.matchAll(/#([0-9A-Za-z가-힣_]{1,30})/g)].map(m => m[1].toLowerCase()))];
      posts.push(x);
      // 데모: 잠시 뒤 서윤이 좋아요, 하린이 댓글
      setTimeout(() => { likes.push({ post_id: x.id, user_id: 'u1', created_at: new Date().toISOString() }); pushNotif({ actor: 'u1', kind: 'like', post_id: x.id }); }, 3000);
      setTimeout(() => { const c = { id: 'c' + id++, post_id: x.id, author: 'u3', parent_id: null, body: '우와 멋지다!', created_at: new Date().toISOString() }; comments.push(c); pushNotif({ actor: 'u3', kind: 'comment', post_id: x.id, comment_id: c.id, comment: { body: c.body } }); }, 6000);
      return wait(x.id, 300);
    },
    async editPost(pid, patch) {
      const p = posts.find(x => x.id === pid && x.author === 'me'); if (!p) throw new Error('고칠 수 없는 글이에요');
      if (patch.body !== undefined && patch.body !== p.body) { p.body = patch.body.trim(); p.edited_at = new Date().toISOString(); p.tags = [...new Set([...p.body.matchAll(/#([0-9A-Za-z가-힣_]{1,30})/g)].map(m => m[1].toLowerCase()))]; }
      if (patch.visibility) p.visibility = patch.visibility;
    },
    async deletePost(pid) { posts = posts.filter(p => !(p.id === pid && p.author === 'me')); notifs = notifs.filter(n => n.post_id !== pid); },
    async like(pid, on) { likes = likes.filter(l => !(l.post_id === pid && l.user_id === 'me')); if (on) likes.push({ post_id: pid, user_id: 'me', created_at: new Date().toISOString() }); },
    async save(pid, on) { saves = saves.filter(l => !(l.post_id === pid && l.user_id === 'me')); if (on) saves.push({ post_id: pid, user_id: 'me', created_at: new Date().toISOString() }); },
    async likers(pid) { return wait(likes.filter(l => l.post_id === pid && !isBlocked(l.user_id)).map(l => ({ user_id: l.user_id, created_at: l.created_at }))); },
    async comments(pid) { return wait(comments.filter(c => c.post_id === pid && !isBlocked(c.author)).map(c => ({ ...c })), 150); },
    async comment(pid, body, parent = null) {
      const c = { id: 'c' + id++, post_id: pid, author: 'me', parent_id: parent, body: body.trim(), created_at: new Date().toISOString() };
      comments.push(c);
      if (parent) setTimeout(() => { const r = { id: 'c' + id++, post_id: pid, author: comments.find(x => x.id === parent)?.author === 'me' ? 'u1' : (comments.find(x => x.id === parent)?.author || 'u1'), parent_id: parent, body: '고마워 ☺', created_at: new Date().toISOString() }; if (r.author !== 'me') comments.push(r); }, 4000);
      return wait({ ...c });
    },
    async deleteComment(cid) {
      const c = comments.find(x => x.id === cid); const p = c && posts.find(x => x.id === c.post_id);
      if (!c || (c.author !== 'me' && p?.author !== 'me')) throw new Error('지울 수 없는 댓글이에요');
      comments = comments.filter(x => x.id !== cid && x.parent_id !== cid);
    },
    async followRequests() { return wait(freqs.map(r => ({ ...r }))); },
    async requestFollow(x) {
      if (!freqs.some(r => r.requester === 'me' && r.target === x)) freqs.push({ requester: 'me', target: x, created_at: new Date().toISOString() });
      // 데모: 지우가 3초 뒤 요청을 수락
      setTimeout(() => {
        if (!freqs.some(r => r.requester === 'me' && r.target === x)) return;
        freqs = freqs.filter(r => !(r.requester === 'me' && r.target === x));
        follows.push({ follower: 'me', followee: x, created_at: new Date().toISOString() });
        pushNotif({ actor: x, kind: 'follow_accept' });
      }, 3000);
      return wait(null, 150);
    },
    async cancelRequest(x) { freqs = freqs.filter(r => !(r.requester === 'me' && r.target === x)); },
    // 데모: 서윤(u1)은 나를 몰래 좋아하고 있다
    async crushes() { return wait(crushes.filter(c => !isBlocked(c.target)).map(c => ({ ...c, mutual: c.target === 'u1', matched_at: c.target === 'u1' ? c.created_at : null }))); },
    async addCrush(x) {
      if (crushes.some(c => c.target === x)) return x === 'u1';
      if (crushes.length >= 3) throw new Error('짝사랑은 3명까지 고를 수 있어요');
      if (crushAdds >= 5) throw new Error('이번 주에는 더 고를 수 없어요. 마음은 천천히!');
      crushAdds++; crushes.push({ target: x, created_at: new Date().toISOString(), seen: x === 'u1' });
      return wait(x === 'u1', 300);
    },
    async removeCrush(x) { crushes = crushes.filter(c => c.target !== x); notifs = notifs.filter(n => !(n.kind === 'crush' && n.actor === x)); },
    async crushSeen() { crushes.forEach(c => { if (c.target === 'u1') c.seen = true; }); },
    async events(from, to) { return wait(events.filter(e => e.day >= from && e.day <= to && !(e.partner && isBlocked(e.owner === 'me' ? e.partner : e.owner))).map(e => ({ ...e }))); },
    async addEvent(e) {
      if (!e.title?.trim()) throw new Error('일정 이름을 적어 주세요');
      const x = { id: 'e' + id++, owner: 'me', partner: e.partner || null, title: e.title.trim().slice(0, 60), day: e.day, at: e.at || null, note: e.note || null, remind: e.remind ?? null, created_at: new Date().toISOString() };
      events.push(x); remindLater(x); return wait({ ...x }, 150);
    },
    async editEvent(eid, e) { const x = events.find(v => v.id === eid); Object.assign(x, { title: e.title, day: e.day, at: e.at || null, note: e.note || null, remind: e.remind ?? null }); remindLater(x); return wait({ ...x }, 120); },
    async deleteEvent(eid) { events = events.filter(v => v.id !== eid); },
    liveEvents() { return () => {}; },
    async acceptRequest(x) {
      if (!freqs.some(r => r.requester === x && r.target === 'me')) throw new Error('이미 처리된 요청이에요');
      freqs = freqs.filter(r => !(r.requester === x && r.target === 'me'));
      notifs = notifs.filter(n => !(n.actor === x && n.kind === 'follow_request'));
      follows.push({ follower: x, followee: 'me', created_at: new Date().toISOString() });
      return wait(null, 150);
    },
    async declineRequest(x) { freqs = freqs.filter(r => !(r.requester === x && r.target === 'me')); notifs = notifs.filter(n => !(n.actor === x && n.kind === 'follow_request')); },
    async notifications() { return wait(notifs.filter(n => !isBlocked(n.actor)).map(n => ({ ...n }))); },
    async readNotifications() { notifs.forEach(n => { n.read_at ||= new Date().toISOString(); }); },
    async deleteNotification(nid) { notifs = notifs.filter(n => n.id !== nid); },
    async sendMessage(to, body, extra) {
      if (isBlocked(to)) throw new Error('new row violates row-level security policy');
      const m = vanish({ id: 'm' + id++, sender_id: 'me', recipient_id: to, body: body || '', created_at: new Date().toISOString(), read_at: null, ...extra });
      msgs.push(m);
      setTimeout(() => h.message?.(m), 30);
      setTimeout(() => { m.read_at = new Date().toISOString(); h.messageUpdate?.(m); h._typing?.(to, true); }, 1200);
      setTimeout(() => {
        h._typing?.(to, false);
        const r = vanish({ id: 'm' + id++, sender_id: to, recipient_id: 'me', body: ['좋아', 'ㅋㅋㅋ 알겠어', '나도 그렇게 생각해!', '눈 오는 날 또 보자'][id % 4], created_at: new Date().toISOString(), read_at: null });
        msgs.push(r); h.message?.(r);
      }, 3000);
      return m;
    },
    async markMessagesRead(p) { msgs.forEach(m => { if (m.sender_id === p && m.recipient_id === 'me') m.read_at ||= new Date().toISOString(); }); },
    async deleteMessage(i) { const m = msgs.find(x => x.id === i); msgs = msgs.filter(x => x.id !== i); h.messageDelete?.({ id: i, ...m }); },
    // 단톡방 (데모)
    async groups() {
      return wait(groups.map(g => {
        const mine = gmsgs.filter(m => m.group_id === g.id), last = mine.at(-1), me = g.members.find(x => x.user_id === 'me');
        return { id: g.id, name: g.name, owner_id: g.owner_id, members: g.members.map(x => x.user_id), last_body: last ? (last.body || (last.image_path ? '사진' : '파일: ' + last.file_name)) : null,
          last_at: last?.created_at || me.joined_at, last_from: last?.sender_id || null, last_kind: last?.kind || null,
          unread: mine.filter(m => m.kind !== 'system' && (m.sender_id !== 'me' || m.kind === 'bot') && m.created_at > me.last_read_at).length,
          mentioned: mine.some(m => m.kind === 'msg' && m.mentions?.includes('me') && m.created_at > me.last_read_at) };
      }));
    },
    async groupMembers(g) { return wait(groups.find(x => x.id === g)?.members.map(x => ({ ...x })) || []); },
    async groupMessages(g, before) { return wait(gmsgs.filter(m => m.group_id === g && (!before || m.created_at < before)).slice(-60)); },
    async sendGroupMessage(g, body, extra) {
      const gr = groups.find(x => x.id === g);
      const m = { id: 'gm' + id++, group_id: g, sender_id: 'me', kind: 'msg', body: body || '', created_at: new Date().toISOString(), ...extra,
        mentions: (extra?.mentions || []).filter(u => u !== 'me' && gr.members.some(x => x.user_id === u)) };
      gmsgs.push(m);
      setTimeout(() => h.groupMessage?.(m), 30);
      // 데모: 친구들이 차례로 읽고, 한 명이 답한다
      gr.members.filter(x => x.user_id !== 'me').forEach((x, i) => setTimeout(() => { x.last_read_at = new Date().toISOString(); groupHooks[g]?.read(x.user_id, x.last_read_at); }, 900 + i * 700));
      setTimeout(() => groupHooks[g]?.typing('u1', true), 1500);
      setTimeout(() => {
        groupHooks[g]?.typing('u1', false);
        const r = { id: 'gm' + id++, group_id: g, sender_id: 'u1', kind: 'msg', body: ['좋아!', 'ㅋㅋㅋㅋ', '나도 갈래', '그날 시간 돼'][id % 4], created_at: new Date().toISOString() };
        gmsgs.push(r); h.groupMessage?.(r);
      }, 3200);
      return m;
    },
    async deleteGroupMessage(i) { gmsgs = gmsgs.filter(x => x.id !== i); h.messageDelete?.({ id: i }); },
    async messagesByIds(group, ids) { return wait((group ? gmsgs : msgs).filter(m => ids.includes(m.id))); },
    async createGroup(name, ids) {
      if (ids.length < 2) throw new Error('나를 빼고 2명 이상 골라 주세요');
      const at = new Date().toISOString(), g = { id: 'g' + id++, name: name || null, owner_id: 'me', members: ['me', ...ids].map(u => ({ user_id: u, joined_at: at, last_read_at: at })) };
      groups.push(g);
      gmsgs.push({ id: 'gm' + id++, group_id: g.id, sender_id: 'me', kind: 'system', body: `눈사람 하나님이 ${ids.map(u => people.find(p => p.id === u)?.display_name + '님').join(', ')}을 초대했어요`, created_at: at });
      return wait(g.id);
    },
    async inviteGroup(g, ids) {
      const gr = groups.find(x => x.id === g), at = new Date().toISOString();
      ids.forEach(u => gr.members.push({ user_id: u, joined_at: at, last_read_at: at }));
      const m = { id: 'gm' + id++, group_id: g, sender_id: 'me', kind: 'system', body: `눈사람 하나님이 ${ids.map(u => people.find(p => p.id === u)?.display_name + '님').join(', ')}을 초대했어요`, created_at: at };
      gmsgs.push(m); setTimeout(() => h.groupMessage?.(m), 30);
    },
    async renameGroup(g, name) {
      const gr = groups.find(x => x.id === g); gr.name = name || null;
      const m = { id: 'gm' + id++, group_id: g, sender_id: 'me', kind: 'system', body: name ? `눈사람 하나님이 방 이름을 '${name}'(으)로 바꿨어요` : '눈사람 하나님이 방 이름을 지웠어요', created_at: new Date().toISOString() };
      gmsgs.push(m); setTimeout(() => h.groupMessage?.(m), 30);
    },
    // 관리자 (데모: 미리보기에서는 관리자로 보여 준다)
    async isAdmin() { return true; },
    async adminIds() { return [...admins]; },
    // 미리보기: ?newadmin=1 로 '관리자가 되었어요' 알림을 볼 수 있다
    async adminWelcome() { return new URLSearchParams(location.search).get('newadmin') ? { by: '김운영', at: new Date().toISOString() } : null; },
    async adminGrant(u) { if (admins.has(u)) throw new Error('이미 관리자예요'); admins.add(u); adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: u, target_name: people.find(p => p.id === u)?.display_name, action: 'grant_admin', note: null, created_at: new Date().toISOString() }); },
    async adminRevoke(u) { if (u === 'me') throw new Error('내 관리자 권한은 다른 관리자만 해제할 수 있어요'); admins.delete(u); adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: u, target_name: people.find(p => p.id === u)?.display_name, action: 'revoke_admin', note: null, created_at: new Date().toISOString() }); },
    // 미리보기: ?suspended=1 로 정지된 계정 화면을 볼 수 있다
    async myStatus() { return new URLSearchParams(location.search).get('suspended') ? 'suspended' : people[0].status; },
    async adminBlocks(u) {
      const all = [...blocks.map(b => ({ blocker: 'me', blocked: b.blocked, created_at: b.created_at })), ...otherBlocks];
      return wait(all.filter(b => !u || b.blocker === u || b.blocked === u).map(b => ({ ...b, blocker_name: people.find(p => p.id === b.blocker)?.display_name || '탈퇴한 회원', blocked_name: people.find(p => p.id === b.blocked)?.display_name || '탈퇴한 회원' })));
    },
    async adminUnblock(a, b) {
      if (a === 'me') { const i = blocks.findIndex(x => x.blocked === b); if (i < 0) throw new Error('이미 풀린 차단이에요'); blocks.splice(i, 1); }
      else { const i = otherBlocks.findIndex(x => x.blocker === a && x.blocked === b); if (i < 0) throw new Error('이미 풀린 차단이에요'); otherBlocks.splice(i, 1); }
      adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: a, target_name: people.find(p => p.id === a)?.display_name, action: 'unblock', note: b, created_at: new Date().toISOString() });
    },
    async adminBanned() { return wait(banned.map(x => ({ ...x }))); },
    async adminUnban(u) { const i = banned.findIndex(x => x.user_id === u); if (i >= 0) banned.splice(i, 1); adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: u, target_name: null, action: 'unban', note: null, created_at: new Date().toISOString() }); },
    async adminStats() { return wait({ members: people.length, active: people.filter(p => p.status === 'active').length, pending: people.filter(p => p.status === 'guardian_pending').length, suspended: people.filter(p => p.status === 'suspended').length, seen_today: people.length, reports_open: adminReports.filter(r => r.status !== 'closed').length, letters: letters.length, messages: msgs.length + gmsgs.length, groups: groups.length }); },
    async adminUsers(q) {
      q = (q || '').trim().toLowerCase();
      return wait(people.filter(p => !q || p.display_name.toLowerCase().includes(q) || p.id === q).map(p => ({ id: p.id, display_name: p.display_name, avatar_url: p.avatar_url, status: p.status, created_at: p.created_at, last_seen_at: p.last_seen_at,
        reported: adminReports.filter(r => r.target_id === p.id).length, is_admin: admins.has(p.id), blocks: [...blocks.map(b => ({ blocker: 'me', blocked: b.blocked })), ...otherBlocks].filter(b => b.blocker === p.id || b.blocked === p.id).length, ...(p.status === 'guardian_pending' ? { guardian_name: '김보호', guardian_contact: '010-0000-0000', guardian_requested_at: t(300) } : {}) })));
    },
    async adminSetStatus(u, st, note) {
      if (u === 'me') throw new Error('내 계정은 바꿀 수 없어요');
      const p = people.find(x => x.id === u), old = p.status; p.status = st;
      adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: u, target_name: p.display_name, action: st === 'suspended' ? 'suspend' : old === 'guardian_pending' ? 'approve_guardian' : 'restore', note: note || null, created_at: new Date().toISOString() });
    },
    async adminReports(all) { return wait(adminReports.filter(r => all || r.status !== 'closed').map(r => ({ ...r, target_status: people.find(p => p.id === r.target_id)?.status }))); },
    async adminInquiries(all) { return wait(inquiries.filter(q => all || q.status !== 'closed').map(q => ({ ...q })), 200); },
    async adminInquirySet(i, st, answer) { const q = inquiries.find(x => x.id === i); if (!q) throw new Error('문의를 찾을 수 없어요'); q.status = st; if (answer && answer.trim()) q.answer = answer.trim().slice(0, 1000); q.closed_at = st === 'closed' ? new Date().toISOString() : null; return wait(null, 200); },
    async adminReportSet(i, st) { const r = adminReports.find(x => x.id === i); r.status = st; r.closed_at = st === 'closed' ? new Date().toISOString() : null; adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: i, target_name: null, action: 'report_' + st, note: null, created_at: new Date().toISOString() }); },
    async adminDeleteMessage(i) {
      adminReports.forEach(r => { r.evidence = r.evidence.map(e => e.id === i ? { ...e, deleted: true } : e); });
      msgs = msgs.filter(m => m.id !== i); gmsgs = gmsgs.filter(m => m.id !== i);
      adminLog.unshift({ id: 'al' + id++, admin_name: '눈사람 하나', target_id: 'u2', target_name: '도현', action: 'delete_message', note: i, created_at: new Date().toISOString() });
      return null;
    },
    async adminLog() { return wait(adminLog.map(x => ({ ...x }))); },
    async leaveGroup(g) { groups = groups.filter(x => x.id !== g); bots = bots.filter(b => b.group_id !== g); },
    async kickGroup(g, u) {
      const gr = groups.find(x => x.id === g); gr.members = gr.members.filter(x => x.user_id !== u);
      sys(g, `방장 눈사람 하나님이 ${nameOf(u)}을 내보냈어요`);
    },
    async giveOwner(g, u) { const gr = groups.find(x => x.id === g); gr.owner_id = u; sys(g, `눈사람 하나님이 ${nameOf(u)}에게 방장을 넘겼어요`); },
    async groupBots(g) { return wait(bots.filter(b => b.group_id === g).sort((a, b) => a.next_at < b.next_at ? -1 : 1).map(b => ({ ...b }))); },
    async addBot(g, body, at, repeat) {
      if (groups.find(x => x.id === g)?.owner_id !== 'me') throw new Error('방장만 채팅봇을 만들 수 있어요');
      if (new Date(at) < Date.now() - 60000) throw new Error('지금부터 1년 안의 시각을 골라 주세요');
      const b = { id: 'b' + id++, group_id: g, body, next_at: new Date(at).toISOString(), repeat };
      bots.push(b);
      // 데모: 몇 분 안이면 그 시각에 실제로 보낸다
      const ms = new Date(at) - Date.now();
      if (ms < 6e5) setTimeout(() => {
        if (!bots.includes(b)) return;
        const m = { id: 'gm' + id++, group_id: g, sender_id: groups.find(x => x.id === g)?.owner_id || 'me', kind: 'bot', body, created_at: new Date().toISOString() };
        gmsgs.push(m); h.groupMessage?.(m);
        if (repeat === 'once') bots = bots.filter(x => x !== b); else b.next_at = new Date(+new Date(b.next_at) + (repeat === 'daily' ? 864e5 : 6048e5)).toISOString();
      }, Math.max(ms, 1500));
      return wait(b.id);
    },
    async delBot(i) { bots = bots.filter(b => b.id !== i); },
    async readGroup(g) { const me = groups.find(x => x.id === g)?.members.find(x => x.user_id === 'me'); if (me) me.last_read_at = new Date().toISOString(); },
    groupRoom(g, on) { groupHooks[g] = on; return { typing() {}, read() {}, close() { delete groupHooks[g]; } }; },
    // 회의 (미리보기: 이 브라우저 안에서만)
    async meetingStart(dest, title) {
      const live = meetings.find(m => !m.ended_at && (dest.group ? m.group_id === dest.group : !m.group_id && [m.a, m.b].includes(dest.to)));
      if (live) return wait({ ...live });
      const m = { id: 'm' + id++, group_id: dest.group || null, a: dest.group ? null : 'me', b: dest.group ? null : dest.to, title: (title || '').trim() || '회의', minutes: '', host: 'me', minutes_by: null, minutes_at: null, started_at: new Date().toISOString(), ended_at: null };
      meetings.unshift(m); setTimeout(() => h.meeting?.({ eventType: 'INSERT', new: { ...m } }), 50);
      return wait({ ...m }, 250);
    },
    async meetings(dest) { return wait(meetings.filter(m => (dest.group ? m.group_id === dest.group : !m.group_id && [m.a, m.b].includes(dest.to))).sort((x, y) => (!!x.ended_at - !!y.ended_at) || (new Date(y.started_at) - new Date(x.started_at))).map(m => ({ ...m })), 150); },
    async meeting(i) { const m = meetings.find(x => x.id === i); return wait(m ? { ...m } : null, 80); },
    async meetingItems(i) { return wait({ items: mItems.filter(x => x.meeting_id === i).map(x => ({ ...x })), votes: mVotes.filter(v => v.meeting_id === i).map(v => ({ ...v })) }, 150); },
    async meetingEnd(i) { const m = meetings.find(x => x.id === i); m.ended_at = new Date().toISOString(); h.meeting?.({ eventType: 'UPDATE', new: { ...m } }); return wait(null, 150); },
    async meetingMinutes(i, text) { const m = meetings.find(x => x.id === i); Object.assign(m, { minutes: text, minutes_by: 'me', minutes_at: new Date().toISOString() }); h.meeting?.({ eventType: 'UPDATE', new: { ...m } }); return wait(null, 150); },
    async meetingTitle(i, title) { const m = meetings.find(x => x.id === i); m.title = title.trim().slice(0, 60) || m.title; h.meeting?.({ eventType: 'UPDATE', new: { ...m } }); return wait(null, 100); },
    async meetingItemAdd(i, kind, body, options) {
      const opts = kind === 'vote' ? (options || []).map(o => o.trim().slice(0, 40)).filter(Boolean) : null;
      if (kind === 'vote' && (opts.length < 2 || opts.length > 6)) throw new Error('투표 선택지는 2~6개로 써 주세요');
      const it = { id: 'mi' + id++, meeting_id: i, kind, body: body.trim().slice(0, 200), options: opts, done: false, created_by: 'me', created_at: new Date().toISOString() };
      mItems.push(it); h.meetingItem?.({ eventType: 'INSERT', new: { ...it } });
      // 데모: 투표를 만들면 서윤이 잠시 뒤 첫 번째에 투표한다
      if (kind === 'vote') setTimeout(() => { const v = { item_id: it.id, meeting_id: i, user_id: 'u1', choice: 0 }; mVotes.push(v); h.meetingVote?.({ eventType: 'INSERT', new: { ...v } }); }, 1800);
      return wait({ ...it }, 150);
    },
    async meetingItemDone(item, done) { const it = mItems.find(x => x.id === item); it.done = !!done; h.meetingItem?.({ eventType: 'UPDATE', new: { ...it } }); return wait(null, 100); },
    async meetingItemDel(item) { mItems = mItems.filter(x => x.id !== item); mVotes = mVotes.filter(v => v.item_id !== item); h.meetingItem?.({ eventType: 'DELETE', old: { id: item } }); return wait(null, 100); },
    async meetingVote(item, choice) {
      const it = mItems.find(x => x.id === item); if (it.done) throw new Error('마감된 투표예요');
      const v = mVotes.find(x => x.item_id === item && x.user_id === 'me');
      if (v && v.choice === choice) { mVotes = mVotes.filter(x => x !== v); h.meetingVote?.({ eventType: 'DELETE', old: { item_id: item, user_id: 'me' } }); }
      else if (v) { v.choice = choice; h.meetingVote?.({ eventType: 'UPDATE', new: { ...v } }); }
      else { const n = { item_id: item, meeting_id: it.meeting_id, user_id: 'me', choice }; mVotes.push(n); h.meetingVote?.({ eventType: 'INSERT', new: { ...n } }); }
      return wait(null, 100);
    },
    meetingRoom(i, on) {
      // 미리보기: 서윤이 회의를 보고 있다가, 내가 통화에 들어가면 음성으로 들어온다
      const st = { u1: { call: false } }; let meta = null, t = null;
      const emit = () => on.peers({ ...st, ...(meta ? { me: meta } : {}) });
      setTimeout(emit, 200);
      return {
        set(m) { meta = m; emit(); clearTimeout(t); if (m.call && !st.u1.call) t = setTimeout(() => { st.u1 = { call: true, cam: false, mic: true, demo: true }; emit(); }, 1500); },
        signal() {},
        close() { clearTimeout(t); },
      };
    },
    async leave() { location.href = location.pathname; },
    async live(handlers) {
      h = handlers;
      setTimeout(() => h.presence?.(new Set(['me', 'u1', 'u3'])), 300);
      // 예약 편지 배달 흉내 (서버에서는 매분 pg_cron 이 배달)
      setInterval(() => letters.forEach(l => { if (!l.delivered && new Date(l.deliver_at) <= Date.now()) { l.delivered = true; (l.recipient_id === 'me' ? h.letterArrive : h.letterUpdate)?.(lite(l)); } }), 1000);
      // 데모: 지우가 20초 뒤 들어왔다가 40초 뒤 나간다
      setTimeout(() => h.presence?.(new Set(['me', 'u1', 'u3', 'u4'])), 20000);
      setTimeout(() => { people.find(p => p.id === 'u4').last_seen_at = new Date().toISOString(); h.presence?.(new Set(['me', 'u1', 'u3'])); }, 40000);
      return { async poke(to) { if (isBlocked(to)) throw new Error('new row violates row-level security policy'); setTimeout(() => h.poke?.({ from: to }), 1500); }, away() {}, back() {}, stop() {} };
    },
    room(partner, onTyping) {
      const prev = h._typing;
      h._typing = (p, on) => { if (p === partner) onTyping(on); };
      return { typing() {}, close() { h._typing = prev; } };
    },
  };
}
