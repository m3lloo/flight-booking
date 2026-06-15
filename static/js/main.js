// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById('tab-' + tab);
        if (panel) panel.classList.add('active');
    });
});

// Mobile menu
function toggleMenu() {
    const m = document.getElementById('mobileMenu');
    if (m) m.classList.toggle('open');
}

// Swap origin/destination
function swapFields() {
    const origin = document.querySelector('[name="origin"]');
    const dest = document.querySelector('[name="destination"]');
    if (origin && dest) {
        const tmp = origin.value;
        origin.value = dest.value;
        dest.value = tmp;
    }
}

// Auto set min dates
document.addEventListener('DOMContentLoaded', () => {
    const today = new Date().toISOString().split('T')[0];
    document.querySelectorAll('input[type=date]').forEach(el => {
        if (!el.value) el.min = today;
    });

    // Check-in/check-out sync
    const ci = document.querySelector('[name="check_in"]');
    const co = document.querySelector('[name="check_out"]');
    if (ci && co) {
        ci.addEventListener('change', () => {
            if (co.value && co.value <= ci.value) {
                const next = new Date(ci.value);
                next.setDate(next.getDate() + 1);
                co.value = next.toISOString().split('T')[0];
            }
            co.min = ci.value;
        });
    }
});

