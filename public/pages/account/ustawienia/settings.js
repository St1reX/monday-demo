document.addEventListener('DOMContentLoaded', async () => {
    const avatarInput = document.getElementById('avatar-input');
    const avatarPreview = document.getElementById('settings-avatar-preview');
    const passwordForm = document.getElementById('password-form');
    const messageEl = document.getElementById('password-message');
    const submitBtn = document.getElementById('save-password-btn');

    function setAvatarImage(src, isUploading = false) {
        avatarPreview.classList.toggle('is-uploading', isUploading);
        avatarPreview.textContent = '';

        const image = document.createElement('img');
        image.src = src;
        image.alt = 'Zdjęcie profilowe';
        avatarPreview.appendChild(image);
    }

    function showMessage(text, type) {
        messageEl.textContent = text;
        messageEl.className = `status-message ${type}`;
        messageEl.style.display = 'flex';
    }

    async function loadUserData() {
        try {
            const res = await fetch('/api/auth/me');
            const data = await res.json();

            if (!data.user) {
                window.location.href = '/logowanie/index.html';
                return;
            }

            document.getElementById('user-username').textContent = data.user.username;
            document.getElementById('user-department').textContent =
                data.user.department || 'Brak przypisanego działu';
            document.getElementById('user-access').textContent = 'System uprawnień';

            if (data.user.avatar) {
                setAvatarImage(data.user.avatar);
            } else {
                avatarPreview.textContent = data.user.username.charAt(0).toUpperCase();
            }
        } catch (error) {
            console.error('Error fetching user data', error);
        }
    }

    avatarPreview.addEventListener('click', () => avatarInput.click());
    avatarPreview.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            avatarInput.click();
        }
    });

    avatarInput.addEventListener('change', async (event) => {
        const file = event.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (readerEvent) => {
            setAvatarImage(readerEvent.target.result, true);
        };
        reader.readAsDataURL(file);

        const formData = new FormData();
        formData.append('avatar', file);

        try {
            const res = await fetch('/api/auth/upload-avatar', {
                method: 'POST',
                body: formData,
            });
            const result = await res.json();

            if (res.ok) {
                setAvatarImage(result.avatarUrl);
                if (window.refreshAuthWidget) window.refreshAuthWidget();
                return;
            }

            avatarPreview.classList.remove('is-uploading');
            alert(result.error || 'Błąd przesyłania zdjęcia');
        } catch (error) {
            avatarPreview.classList.remove('is-uploading');
            console.error('Avatar upload error', error);
            alert('Błąd połączenia z serwerem');
        }
    });

    passwordForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const currentPassword = document.getElementById('current-password').value;
        const newPassword = document.getElementById('new-password').value;
        const confirmPassword = document.getElementById('confirm-password').value;

        if (newPassword !== confirmPassword) {
            showMessage('Hasła nie są identyczne', 'error');
            return;
        }

        if (newPassword.length < 4) {
            showMessage('Nowe hasło musi mieć co najmniej 4 znaki', 'error');
            return;
        }

        submitBtn.classList.add('btn-loading');
        submitBtn.disabled = true;
        messageEl.style.display = 'none';

        try {
            const res = await fetch('/api/auth/change-password', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    currentPassword,
                    newPassword,
                }),
            });
            const data = await res.json();

            if (res.ok) {
                showMessage('Hasło zostało zmienione pomyślnie', 'success');
                passwordForm.reset();
            } else {
                showMessage(data.error || 'Wystąpił błąd podczas zmiany hasła', 'error');
            }
        } catch (error) {
            console.error('Change password error', error);
            showMessage('Błąd połączenia z serwerem', 'error');
        } finally {
            submitBtn.classList.remove('btn-loading');
            submitBtn.disabled = false;
        }
    });

    await loadUserData();
});
