<?php
session_start();
require "../app/models/User.php";

$error="";

if($_POST){
    $user = User::login($_POST['email'],$_POST['password']);

    if(!$user){
        $error="Invalid email or password";
    } else {
        $_SESSION['user']=$user;
        header("Location: dashboard.php");
        exit;
    }
}
?>
<!DOCTYPE html>
<html>
<head>
<title>OpticSmile Login</title>
<script src="https://cdn.tailwindcss.com"></script>
</head>
<body class="bg-blue-100 flex justify-center items-center min-h-screen">

<form method="POST" class="bg-white p-8 rounded shadow w-96">
<h2 class="text-2xl font-bold mb-4 text-center">🦷 OpticSmile</h2>

<?php if($error): ?>
<div class="bg-red-100 text-red-600 p-2 mb-3"><?= $error ?></div>
<?php endif; ?>

<input name="email" placeholder="Email" class="border p-2 w-full mb-3" required>
<input type="password" name="password" placeholder="Password" class="border p-2 w-full mb-3" required>

<button class="bg-blue-600 text-white w-full p-2 rounded">Login</button>
</form>
</body>
</html>
