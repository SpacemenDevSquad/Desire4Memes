from flask_wtf import FlaskForm
from wtforms.fields import StringField, SubmitField, PasswordField
from wtforms.validators import DataRequired, EqualTo, Email, Length

# Error messages are written to be shown to the user as-is (see flash_form_errors in routes/auth.py)

class SignUpForm(FlaskForm):
    username = StringField("Email", validators = [
        DataRequired("Please enter your email."),
        Email("Please enter a valid email address."),
    ])
    password = PasswordField("Password", validators = [
        DataRequired("Please enter a password."),
        Length(min = 8, message = "Password must be at least 8 characters."),
    ])
    confirm_password = PasswordField("Confirm Password", validators = [
        DataRequired("Please confirm your password."),
        EqualTo("password", "Passwords do not match."),
    ])
    submit = SubmitField("Sign Up")

class LoginForm(FlaskForm):
    username = StringField("Email", validators = [DataRequired("Please enter your email.")])
    password = PasswordField("Password", validators = [DataRequired("Please enter your password.")])
    submit = SubmitField("Login")
