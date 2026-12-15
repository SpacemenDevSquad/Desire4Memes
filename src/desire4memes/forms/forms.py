from flask_wtf import FlaskForm
from wtforms.fields import StringField, SubmitField, PasswordField
from wtforms.validators import DataRequired, EqualTo, Email, Length, ValidationError
from sqlalchemy import Select

from desire4memes.extensions import db
from desire4memes.models import User
from desire4memes.queries.user import get_user

# Error messages are written to be shown to the user as-is (see flash_form_errors in routes/auth.py)

# Validators

def isGCCEmail(email: str):
    return "@gcc.edu" in email.lower()

def emailInDatabase(email: str):
    return get_user(email) != None

# Forms

class SignUpForm(FlaskForm):
    username = StringField("Email", validators = [
        DataRequired("Please enter your email."),
        Email("Please enter a valid email address."),
    ])

    def validate_username(self, field):
        if not isGCCEmail(field.data):
            raise ValidationError("Not a valid GCC email")

        if emailInDatabase(field.data):
            raise ValidationError("Email already exists in database")

    password = PasswordField("Password", validators = [
        DataRequired("Please enter a password."),
        Length(min = 8, message = "Password must be at least 8 characters."),
    ])
    confirm_password = PasswordField("Confirm Password", validators = [
        DataRequired("Please confirm your password."),
        EqualTo("password", "Passwords do not match."),
    ])
    submit = SubmitField("Sign Up")

class ChangeEmailForm(FlaskForm):
    """Settings: the new email. The "already used by someone else" check is in the route."""
    email = StringField("New email", validators = [
        DataRequired("Please enter your new email."),
        Email("Please enter a valid email address."),
        Length(max = 64, message = "Email must be at most 64 characters."),
    ])
    submit = SubmitField("Change Email")

    def validate_email(self, field):
        if not isGCCEmail(field.data):
            raise ValidationError("Not a valid GCC email")

class ChangePasswordForm(FlaskForm):
    """Settings: the current password (checked in the route) and the new one, typed twice."""
    current_password = PasswordField("Current Password", validators = [
        DataRequired("Please enter your current password."),
    ])
    new_password = PasswordField("New Password", validators = [
        DataRequired("Please enter a new password."),
        Length(min = 8, message = "Password must be at least 8 characters."),
    ])
    confirm_password = PasswordField("Confirm New Password", validators = [
        DataRequired("Please confirm your new password."),
        EqualTo("new_password", "New passwords do not match."),
    ])
    submit = SubmitField("Change Password")

class AddModeratorForm(FlaskForm):
    """Owners only (/settings/moderators): the email of an existing account to make a moderator."""
    email = StringField("Email", validators = [
        DataRequired("Please enter an email."),
        Email("Please enter a valid email address."),
        Length(max = 64, message = "Email must be at most 64 characters."),
    ])
    submit = SubmitField("Add Moderator")

class RemoveModeratorForm(FlaskForm):
    """No fields: only carries the CSRF token for each "Remove" button."""
    submit = SubmitField("Remove")

class ResendVerificationForm(FlaskForm):
    """No fields: only carries the CSRF token for the "Resend email" button."""
    submit = SubmitField("Resend email")

class ConfirmEmailForm(FlaskForm):
    """No fields: only carries the CSRF token for the "Verify my email" button on the emailed link's page."""
    submit = SubmitField("Verify my email")

class LoginForm(FlaskForm):
    username = StringField("Email", validators = [DataRequired("Please enter your email.")])
    password = PasswordField("Password", validators = [DataRequired("Please enter your password.")])
    submit = SubmitField("Login")
