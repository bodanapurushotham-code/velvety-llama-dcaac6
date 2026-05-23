/**
 * ==========================================================================================
 * HARIESHWAR AI — TITANIUM FIXES & PAYMENT GATEWAY v2.0
 * Features: Obfuscation, Sync, Razorpay Upgrade, Admin Gifting, User-to-User Gifting
 * ==========================================================================================
 */

// ─── WAIT FOR FIREBASE ────────────────────────────────────────────────────────
function _fsReady() {
    return !!(window._fsDoc && window._fsSetDoc && window._fsGetDoc &&
              window._fsCollection && window._fsGetDocs && window._currentUser);
}

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function _obfuscate(str) {
    try { return btoa(unescape(encodeURIComponent(str))); } catch { return str; }
}
function _deobfuscate(str) {
    try { return decodeURIComponent(escape(atob(str))); } catch { return str; }
}

function _sanitiseHistory(history) {
    return (history || []).map(msg => ({
        role: msg.role,
        parts: [{ text: (msg.parts?.[0]?.text || '').substring(0, 8000) }],
    }));
}

// ─── FIRESTORE CHAT STORAGE + CROSS-DEVICE SYNC ───────────
window.saveChatToStorage = async function () {
    if (!appState.chatHistory.length) return;
    appState.sessions[appState.currentChatId] = appState.chatHistory;

    try {
        localStorage.setItem('titanium_sessions', _obfuscate(JSON.stringify(appState.sessions)));
        localStorage.setItem('last_session_id', appState.currentChatId);
    } catch (e) {
        const keys = Object.keys(appState.sessions).sort();
        if (keys.length > 20) delete appState.sessions[keys[0]];
    }

    if (!_fsReady()) return;
    try {
        const uid        = window._currentUser.uid;
        const sessionRef = window._fsDoc(`users/${uid}/sessions/${appState.currentChatId}`);
        const sanitized  = _sanitiseHistory(appState.chatHistory);
        const firstUser  = sanitized.find(m => m.role === 'user')?.parts[0]?.text || '';

        await window._fsSetDoc(sessionRef, {
            chatHistory:  sanitized,
            firstMessage: firstUser.substring(0, 100),
            updatedAt:    (window._fsTimestamp && window._fsTimestamp()) || new Date().toISOString(),
            messageCount: sanitized.length,
        });
    } catch (e) { console.warn('[Fixes] Firestore save error:', e.message); }
};

window.deleteSession = async function (e, id) {
    e.stopPropagation();
    if (!confirm('Delete this archive?')) return;

    delete appState.sessions[id];
    try {
        localStorage.setItem('titanium_sessions', _obfuscate(JSON.stringify(appState.sessions)));
    } catch (err) { }

    if (_fsReady()) {
        try {
            const uid = window._currentUser.uid;
            if (window._fsDeleteDoc) {
                await window._fsDeleteDoc(window._fsDoc(`users/${uid}/sessions/${id}`));
            }
        } catch (err) { console.warn('[Fixes] Firestore delete error:', err.message); }
    }
    if (id === appState.currentChatId) {
        if (window.startNewChat) window.startNewChat();
    } else {
        if (window.renderHistoryList) window.renderHistoryList();
    }
};

const _originalCallGemini = window.callGemini;
window.callGemini = async function () {
    const activeKey = (window._ADMIN_GEMINI_KEY || window.API_KEY || '').trim();
    if (!activeKey || activeKey === 'AIzaSyD1z9PVCwPE_J-yq1ndb3P2Ho6N8hFr4sE') {
        if (window.appendMessage) window.appendMessage('bot', '⚠️ **API Key Missing.** Add your Gemini key in the Admin Panel → API Keys tab.');
        return;
    }
    if (_originalCallGemini) _originalCallGemini();
};

// ============================================================================
// 💳 RAZORPAY PAYMENT GATEWAY & GIFTING SYSTEM
// ============================================================================

const PLAN_PRICES = { basic: 49900, unlimited: 99900 }; // paise (499 INR / 999 INR)
const PLAN_NAMES = { basic: 'Basic', unlimited: 'Unlimited Elite' };

// ─── 1. CORE HELPER: FIND USER BY EMAIL ──────────────────────────────────────
async function _findUserByEmail(email) {
    if (!window._fsCollection || !window._fsGetDocs) return null;
    try {
        const usersRef = window._fsCollection('users');
        const q = window._fsQuery(usersRef, window._fsWhere("email", "==", email.trim().toLowerCase()));
        const snapshot = await window._fsGetDocs(q);
        if (snapshot.empty) return null;
        return { uid: snapshot.docs[0].id, ...snapshot.docs[0].data() };
    } catch (e) {
        console.error("Error finding user:", e);
        return null;
    }
}

// ─── 2. SELF UPGRADE: OVERRIDE selectPlan() ──────────────────────────────────
const _originalSelectPlan = window.selectPlan;
window.selectPlan = function(plan) {
    if (!window._currentUser) {
        alert("Please sign in with Google first to upgrade your plan.");
        return;
    }

    const currentPlan = (typeof plansState !== 'undefined') ? plansState.currentPlan : 'free';
    if (plan === currentPlan) return;

    if (plan === 'free') {
        if (_originalSelectPlan) _originalSelectPlan(plan);
        return;
    }

    const confirmed = confirm(
        `Upgrade to ${PLAN_NAMES[plan]} Plan\n\n` +
        `You are about to be redirected to the secure payment gateway.\n` +
        `Proceed to checkout?`
    );
    if (!confirmed) return;

    const user = window._currentUser;

    const options = {
        "key": "rzp_test_SsMFcskhSr4QBe", // 🔴 PASTE YOUR RAZORPAY KEY ID HERE
        "amount": PLAN_PRICES[plan], 
        "currency": "INR",
        "name": "Harieshwar AI Titanium",
        "description": `Titanium ${PLAN_NAMES[plan]} Access`,
        "image": "icon.png", 
        "handler": async function (response) {
            console.log("Payment Successful! ID:", response.razorpay_payment_id);
            
            if (window.activatePlan) {
                window.activatePlan(plan);
                if (window.showPlansToast) window.showPlansToast(`🎉 Successfully upgraded to ${PLAN_NAMES[plan]}!`);
                if (window.closePlansModal) window.closePlansModal();
            }

            try {
                if (_fsReady() && window._fsUpdateDoc) {
                    const userRef = window._fsDoc(`users/${user.uid}`);
                    await window._fsUpdateDoc(userRef, {
                        plan: plan,
                        paymentId: response.razorpay_payment_id,
                        upgradedAt: new Date().toISOString()
                    });
                }
            } catch (error) { console.warn("Could not save plan to Firestore", error); }
        },
        "prefill": {
            "name": user.displayName || "Titanium User",
            "email": user.email || "",
            "contact": "9121166397"
        },
        "theme": { "color": "#00cec9" }
    };

    if (typeof Razorpay === 'undefined') {
        alert("Payment gateway failed to load. Please check your connection.");
        return;
    }

    const rzp = new Razorpay(options);
    rzp.on('payment.failed', function (res){ alert("Payment failed: " + res.error.description); });
    rzp.open();
};

// ─── 3. ADMIN PANEL: DIRECT GIFTING (NO PAYMENT) ─────────────────────────────
window.adminSendGift = async function(recipientEmail, plan) {
    if (!window._currentUser) return alert("Admin not signed in.");
    
    const targetUser = await _findUserByEmail(recipientEmail);
    if (!targetUser) return alert("User not found! Make sure the email is correct.");

    try {
        const giftRef = window._fsDoc(window._fsCollection('gifts')); // Auto-generate ID
        await window._fsSetDoc(giftRef, {
            fromUid: window._currentUser.uid,
            fromName: "Titanium Admin",
            toUid: targetUser.uid,
            toEmail: recipientEmail,
            plan: plan,
            status: "unclaimed",
            paymentId: "ADMIN_OVERRIDE",
            createdAt: new Date().toISOString()
        });
        alert(`Success! ${PLAN_NAMES[plan]} plan sent to ${recipientEmail}.`);
    } catch (error) {
        console.error("Admin gift failed:", error);
        alert("Failed to send gift. Check console.");
    }
};

// ─── 4. USER-TO-USER: RAZORPAY GIFTING ───────────────────────────────────────
window.userGiftPlan = async function(recipientEmail, plan) {
    const sender = window._currentUser;
    if (!sender) return alert("Please sign in to send a gift.");
    if (sender.email === recipientEmail) return alert("You cannot gift yourself! Use the upgrade menu instead.");

    const targetUser = await _findUserByEmail(recipientEmail);
    if (!targetUser) return alert("We couldn't find a Titanium user with that email. Ask them to sign up first!");

    const confirmed = confirm(`Buy the ${PLAN_NAMES[plan]} Plan for ${recipientEmail}?\nProceed to secure payment?`);
    if (!confirmed) return;

    const options = {
        "key": "rzp_test_YOUR_API_KEY_HERE", // 🔴 PASTE YOUR RAZORPAY KEY ID HERE
        "amount": PLAN_PRICES[plan],
        "currency": "INR",
        "name": "Harieshwar AI Titanium",
        "description": `Gift: ${PLAN_NAMES[plan]} for ${recipientEmail}`,
        "image": "icon.png",
        "handler": async function (response) {
            try {
                const giftRef = window._fsDoc(window._fsCollection('gifts'));
                await window._fsSetDoc(giftRef, {
                    fromUid: sender.uid,
                    fromName: sender.displayName || "A generous friend",
                    toUid: targetUser.uid,
                    toEmail: recipientEmail,
                    plan: plan,
                    status: "unclaimed",
                    paymentId: response.razorpay_payment_id,
                    createdAt: new Date().toISOString()
                });
                alert(`🎉 Payment successful! ${recipientEmail} has been sent the ${PLAN_NAMES[plan]} plan!`);
            } catch (error) {
                alert("Payment went through, but gift logging failed. Contact admin.");
            }
        },
        "prefill": { "name": sender.displayName, "email": sender.email },
        "theme": { "color": "#00cec9" }
    };

    const rzp = new Razorpay(options);
    rzp.on('payment.failed', function (res) { alert("Payment failed: " + res.error.description); });
    rzp.open();
};

// ─── 5. RECEIVER LOGIC: AUTO-CLAIM GIFTS ON LOGIN ────────────────────────────
window.checkAndClaimGifts = async function() {
    const user = window._currentUser;
    if (!user || !_fsReady()) return;

    try {
        const giftsRef = window._fsCollection('gifts');
        const q = window._fsQuery(
            giftsRef, 
            window._fsWhere("toUid", "==", user.uid),
            window._fsWhere("status", "==", "unclaimed")
        );
        
        const snapshot = await window._fsGetDocs(q);
        if (snapshot.empty) return;

        for (const doc of snapshot.docs) {
            const giftData = doc.data();
            
            const userRef = window._fsDoc(`users/${user.uid}`);
            if (window._fsUpdateDoc) {
                await window._fsUpdateDoc(userRef, {
                    plan: giftData.plan,
                    upgradedAt: new Date().toISOString(),
                    giftedBy: giftData.fromName
                });

                await window._fsUpdateDoc(window._fsDoc(`gifts/${doc.id}`), {
                    status: "claimed",
                    claimedAt: new Date().toISOString()
                });
            }

            alert(`🎁 SURPRISE! ${giftData.fromName} just gifted you the ${PLAN_NAMES[giftData.plan]} Plan! Enjoy Titanium Pro!`);
            if (window.activatePlan) window.activatePlan(giftData.plan);
            if (window.renderProfile) window.renderProfile(); // Update UI if method exists
        }
    } catch (e) { console.error("Error checking gifts:", e); }
};

// Hook the claim check into the auth state flow (runs a few seconds after load)
setTimeout(() => {
    if (window._currentUser) window.checkAndClaimGifts();
}, 4000);